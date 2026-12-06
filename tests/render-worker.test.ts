import {
  beforeAll,
  beforeEach,
  afterAll,
  afterEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";
import { randomUUID } from "node:crypto";
import { connect, migrate, type Database } from "../lib/db";
import { enqueue, claim, complete } from "../lib/jobs/queue";
import { renderQueuedIdea } from "../lib/jobs/render";
import { renderCheckpoint, withRenderDeadline } from "../lib/media/runtime";
import { generateIdea } from "../lib/content/generate";
import { saveBrand, brandSchema } from "../lib/content/brand";
import { requestProduction } from "../lib/media/production";
import { setPaused } from "../lib/content/drafts";
const jar = vi.hoisted(() => ({ get: vi.fn() }));
vi.mock("next/headers", () => ({ cookies: async () => jar }));
import { createSession } from "../lib/auth/session";
import { POST } from "../app/api/render/route";
let db: Database;
const secret = "render-test-secret-with-at-least-32-characters";
const request = (body: unknown, origin = "https://studio.test") =>
  new Request("https://studio.test/api/render", {
    method: "POST",
    headers: { origin, "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
describe("Vercel production job boundary", () => {
  beforeAll(async () => {
    db = await connect("pglite:");
    await migrate(db);
  });
  beforeEach(async () => {
    vi.stubEnv("SESSION_SECRET", secret);
    vi.stubEnv("TOKEN_ENCRYPTION_KEY", secret);
    vi.stubEnv("OWNER_PASSWORD", "testing-password");
    vi.stubEnv("PROVIDER_MODE", "mock");
    vi.stubEnv("MEDIA_STORAGE", "local");
    vi.stubEnv("VERCEL", "0");
    vi.stubEnv("DRY_RUN", "1");
    vi.stubEnv("FREE_LLM_MODE", "0");
    vi.stubEnv("GEMINI_FREE_TIER_ONLY", "0");
    await db.exec(
      "TRUNCATE jobs,settings,ideas,accounts,drafts,assets CASCADE",
    );
    jar.get.mockReset();
    (globalThis as unknown as { instagramDb: Promise<Database> }).instagramDb =
      Promise.resolve(db);
  });
  afterEach(() => {
    vi.unstubAllEnvs();
  });
  afterAll(async () => {
    await db.close();
    delete (globalThis as unknown as { instagramDb?: Promise<Database> })
      .instagramDb;
  });
  it("rejects anonymous, cross-origin and malformed requests before touching jobs", async () => {
    expect((await POST(request({ mode: "check" }))).status).toBe(401);
    jar.get.mockReturnValue({ value: await createSession(secret) });
    expect(
      (await POST(request({ mode: "check" }, "https://attacker.test"))).status,
    ).toBe(403);
    expect(
      (await POST(request({ mode: "render", ideaId: "bad" }))).status,
    ).toBe(400);
    expect((await POST(request({ mode: "publish" }))).status).toBe(400);
    const proxied = new Request("http://localhost/api/render", {
      method: "POST",
      headers: {
        host: "studio.test",
        "x-forwarded-proto": "https",
        origin: "https://studio.test",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ mode: "render", ideaId: randomUUID() }),
    });
    expect((await POST(proxied)).status).toBe(200);
    expect(await db.query("SELECT * FROM jobs")).toHaveLength(0);
  });
  it("claims only the requested production job and fences competing requests", async () => {
    const unrelated = await enqueue(db, "produce", {}, randomUUID());
    const publication = await enqueue(db, "publish", {}, randomUUID());
    const target = await enqueue(db, "produce", {}, randomUUID());
    expect(await claim(db, ["produce"], 120, publication)).toBeUndefined();
    const first = await claim(db, ["produce"], 120, target);
    expect(first?.id).toBe(target);
    expect(await claim(db, ["produce"], 120, target)).toBeUndefined();
    expect(await complete(db, first!)).toBe(true);
    expect(
      await db.query("SELECT id FROM jobs WHERE status='queued' ORDER BY id"),
    ).toHaveLength(2);
    expect((await claim(db, ["produce"], 120, unrelated))?.id).toBe(unrelated);
  });
  it("yields before another provider call when the request budget is short", async () => {
    const paid = vi.fn();
    await expect(
      withRenderDeadline(1000, async () => {
        renderCheckpoint(150000);
        paid();
      }),
    ).rejects.toThrow(/checkpoint/);
    expect(paid).not.toHaveBeenCalled();
    expect(() => renderCheckpoint(150000)).not.toThrow();
  });
  it("renders the selected fixture through the existing queue, preserves pause and leaves publishing alone", async () => {
    await saveBrand(
      db,
      brandSchema.parse({
        niche: "LOCAL RENDER FIXTURE",
        audience: "Isolated render tests",
        language: "English",
        timezone: "UTC",
        pillars: ["Fixtures"],
      }),
    );
    await db.query(
      "INSERT INTO accounts(id,username,mode) VALUES('render-fixture','LOCAL_FIXTURE','mock')",
    );
    const ideaId = await generateIdea(
      db,
      "LOCAL FIXTURE · on-demand image",
      "image",
    );
    await db.query(
      "UPDATE ideas SET state='concept_selected',brief=brief||'{\"chosen\":0}'::jsonb WHERE id=$1",
      [ideaId],
    );
    await requestProduction(db, ideaId, "render-fixture");
    await enqueue(db, "publish", {}, "unrelated-publication");
    await setPaused(db, true);
    expect((await renderQueuedIdea(db, ideaId)).status).toBe("paused");
    await setPaused(db, false);
    const result = await renderQueuedIdea(db, ideaId);
    expect(result.status).toBe("completed");
    expect("draftId" in result && result.draftId).toBeTruthy();
    expect(
      (
        await db.query<{ status: string }>(
          "SELECT status FROM jobs WHERE type='publish'",
        )
      )[0].status,
    ).toBe("queued");
    expect((await renderQueuedIdea(db, ideaId)).status).toBe("completed");
    expect(
      await db.query("SELECT id FROM drafts WHERE idea_id=$1", [ideaId]),
    ).toHaveLength(1);
  });
});
