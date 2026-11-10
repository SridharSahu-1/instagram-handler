import {
  beforeAll,
  beforeEach,
  afterAll,
  afterEach,
  describe,
  it,
  expect,
  vi,
} from "vitest";
import { randomUUID } from "node:crypto";
import { connect, migrate, type Database } from "../lib/db";
import { enqueue, claim, complete, heartbeat } from "../lib/jobs/queue";
import {
  createDraft,
  editCaption,
  approveAndSchedule,
  setPaused,
  type Draft,
} from "../lib/content/drafts";
import { publishScheduled } from "../lib/instagram/publish";
import { repairScheduledJobs, runOne } from "../lib/jobs/runner";
import { seal } from "../lib/crypto";
let db: Database;
const secret = "testing-long-enough-secret-for-publication";
async function draftFixture(mode = "mock") {
  await db.query(
    `INSERT INTO accounts(id,username,mode,token_encrypted,token_expires_at) VALUES ('account','studio',$1,$2,now()+interval '1 day') ON CONFLICT DO NOTHING`,
    [mode, seal("access-token", secret)],
  );
  const asset = randomUUID();
  await db.query(
    "INSERT INTO assets(id,object_key,mime,bytes,checksum) VALUES($1,$2,'image/jpeg',4,'test')",
    [asset, randomUUID()],
  );
  const id = await createDraft(db, {
    topic: "An original idea",
    format: "image",
    accountId: "account",
    caption: "A useful caption",
    assets: [asset],
  });
  const [draft] = await db.query<Draft>("SELECT * FROM drafts WHERE id=$1", [
    id,
  ]);
  return draft;
}
async function scheduleFixture(mode = "mock") {
  const draft = await draftFixture(mode);
  const id = await approveAndSchedule(
    db,
    draft.id,
    draft.revision,
    draft.revision_hash,
    new Date(),
  );
  return { draft, id };
}
describe("persistent publication", () => {
  beforeAll(async () => {
    db = await connect("pglite:");
    await migrate(db);
  });
  beforeEach(async () => {
    vi.stubEnv("SESSION_SECRET", secret);
    vi.stubEnv("TOKEN_ENCRYPTION_KEY", secret);
    vi.stubEnv("OWNER_PASSWORD", "testing-password");
    vi.stubEnv("DRY_RUN", "1");
    vi.stubEnv("PROVIDER_MODE", "mock");
    (globalThis as unknown as { instagramDb: Promise<Database> }).instagramDb =
      Promise.resolve(db);
    await db.exec(
      "TRUNCATE jobs,accounts,assets,settings,drafts,content_revisions,approvals,scheduled_posts,publish_attempts,published_media CASCADE",
    );
  });
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });
  afterAll(async () => {
    delete (globalThis as unknown as { instagramDb?: Promise<Database> })
      .instagramDb;
    await db.close();
  });
  it("deduplicates enqueue and prevents simultaneous claim", async () => {
    const first = await enqueue(db, "publish", {}, "dedupe");
    const second = await enqueue(db, "publish", {}, "dedupe");
    expect(first).toBe(second);
    const results = await Promise.all([claim(db), claim(db)]);
    expect(results.filter(Boolean)).toHaveLength(1);
  });
  it("recovers an expired lease and fences the old worker", async () => {
    await enqueue(db, "publish", {}, "recover");
    const old = (await claim(db))!;
    await db.query(
      "UPDATE jobs SET lease_until=now()-interval '1 second' WHERE id=$1",
      [old.id],
    );
    const replacement = (await claim(db))!;
    expect(replacement.id).toBe(old.id);
    expect(replacement.lease_token).not.toBe(old.lease_token);
    expect(await complete(db, old)).toBe(false);
    expect(await heartbeat(db, old)).toBe(false);
    expect(await complete(db, replacement)).toBe(true);
  });
  it("invalidates approval on edit and will not publish an old revision", async () => {
    const { draft, id } = await scheduleFixture();
    await editCaption(db, draft.id, 1, "Edited caption");
    await expect(
      approveAndSchedule(db, draft.id, 1, draft.revision_hash, new Date()),
    ).rejects.toThrow(/stale/);
    await publishScheduled(db, id, async () => {});
    expect(await db.query("SELECT * FROM published_media")).toHaveLength(0);
    const [row] = await db.query<{ status: string }>(
      "SELECT status FROM scheduled_posts WHERE id=$1",
      [id],
    );
    expect(row.status).toBe("canceled");
  });
  it("does not publish while paused; dry-run becomes an explicit simulation", async () => {
    const { id } = await scheduleFixture();
    await setPaused(db, true);
    expect(await runOne(db)).toBe(false);
    expect(await db.query("SELECT * FROM published_media")).toHaveLength(0);
    await setPaused(db, false);
    expect(await runOne(db)).toBe(true);
    expect(await runOne(db)).toBe(false);
    const [media] = await db.query<{ simulated: boolean; remote_id: null }>(
      "SELECT * FROM published_media",
    );
    expect(media.simulated).toBe(true);
    expect(media.remote_id).toBeNull();
    const [row] = await db.query<{ status: string }>(
      "SELECT status FROM scheduled_posts WHERE id=$1",
      [id],
    );
    expect(row.status).toBe("simulated");
  });
  it("repairs a schedule left without a job after a crash", async () => {
    const { id } = await scheduleFixture();
    await db.query("DELETE FROM jobs");
    await repairScheduledJobs(db);
    await runOne(db);
    expect(
      await db.query("SELECT * FROM published_media WHERE scheduled_id=$1", [
        id,
      ]),
    ).toHaveLength(1);
  });
  it("rechecks the revision atomically if an edit races with publication preparation", async () => {
    const { draft, id } = await scheduleFixture();
    await publishScheduled(db, id, async () => {
      await editCaption(
        db,
        draft.id,
        1,
        "A changed caption during preparation",
      );
    });
    expect(await db.query("SELECT * FROM published_media")).toHaveLength(0);
  });
  it("skips missed slots instead of releasing overdue posts", async () => {
    const { id } = await scheduleFixture();
    await db.query(
      "UPDATE scheduled_posts SET scheduled_at=now()-interval '1 day' WHERE id=$1",
      [id],
    );
    await runOne(db);
    const [row] = await db.query<{ status: string }>(
      "SELECT status FROM scheduled_posts WHERE id=$1",
      [id],
    );
    expect(row.status).toBe("missed");
    expect(await db.query("SELECT * FROM published_media")).toHaveLength(0);
  });
  it("never blindly repeats an outbound publish after ambiguous success", async () => {
    const { id } = await scheduleFixture("live");
    vi.stubEnv("PROVIDER_MODE", "live");
    vi.stubEnv("DRY_RUN", "0");
    vi.stubEnv("APP_URL", "https://studio.example.com");
    const remote = vi
      .fn()
      .mockResolvedValueOnce(Response.json({ data: [] }))
      .mockResolvedValueOnce(Response.json({ id: "container-1" }))
      .mockResolvedValueOnce(Response.json({ status_code: "FINISHED" }))
      .mockRejectedValueOnce(new Error("socket reset after sending"));
    vi.stubGlobal("fetch", remote);
    await expect(publishScheduled(db, id, async () => {})).rejects.toThrow(
      /uncertain/,
    );
    await publishScheduled(db, id, async () => {});
    expect(remote).toHaveBeenCalledTimes(4);
    const [row] = await db.query<{ status: string }>(
      "SELECT status FROM scheduled_posts WHERE id=$1",
      [id],
    );
    expect(row.status).toBe("needs_reconciliation");
  });
  it("prepares media ahead of the slot without publishing early and reuses the container", async () => {
    const { id } = await scheduleFixture("live");
    vi.stubEnv("PROVIDER_MODE", "live");
    vi.stubEnv("DRY_RUN", "0");
    vi.stubEnv("APP_URL", "https://studio.example.com");
    await db.query(
      "UPDATE scheduled_posts SET scheduled_at=now()+interval '2 minutes' WHERE id=$1",
      [id],
    );
    const remote = vi
      .fn()
      .mockResolvedValueOnce(Response.json({ data: [] }))
      .mockResolvedValueOnce(Response.json({ id: "prepared-container" }))
      .mockResolvedValueOnce(Response.json({ status_code: "FINISHED" }))
      .mockResolvedValueOnce(Response.json({ data: [] }))
      .mockResolvedValueOnce(Response.json({ status_code: "FINISHED" }))
      .mockResolvedValueOnce(Response.json({ id: "published-at-slot" }));
    vi.stubGlobal("fetch", remote);
    await expect(publishScheduled(db, id, async () => {})).rejects.toThrow(
      /waiting for the publishing slot/,
    );
    expect(remote).toHaveBeenCalledTimes(3);
    expect(await db.query("SELECT * FROM published_media")).toHaveLength(0);
    await db.query(
      "UPDATE scheduled_posts SET scheduled_at=now() WHERE id=$1",
      [id],
    );
    await publishScheduled(db, id, async () => {});
    expect(remote).toHaveBeenCalledTimes(6);
    const [media] = await db.query<{ remote_id: string }>(
      "SELECT * FROM published_media",
    );
    expect(media.remote_id).toBe("published-at-slot");
  });
  it("blocks fixture content from a real account after dry-run is switched off", async () => {
    const { id, draft } = await scheduleFixture("live");
    vi.stubEnv("DRY_RUN", "0");
    vi.stubEnv("PROVIDER_MODE", "live");
    vi.stubEnv("APP_URL", "https://studio.example.com");
    await db.query(
      "UPDATE drafts SET brief='{\"fixture\":true}'::jsonb WHERE id=$1",
      [draft.id],
    );
    const remote = vi.fn();
    vi.stubGlobal("fetch", remote);
    await expect(publishScheduled(db, id, async () => {})).rejects.toThrow(
      /Fixture content/,
    );
    expect(remote).not.toHaveBeenCalled();
  });
  it("records real-mode API success and repairs a crash after remote ID persistence", async () => {
    const { id, draft } = await scheduleFixture("live");
    await db.query(
      "INSERT INTO publish_attempts(id,scheduled_id,state,remote_id) VALUES ($1,$2,'published','remote-123')",
      [randomUUID(), id],
    );
    await repairScheduledJobs(db);
    await repairScheduledJobs(db);
    const media = await db.query<{ remote_id: string; simulated: boolean }>(
      "SELECT * FROM published_media WHERE draft_id=$1",
      [draft.id],
    );
    expect(media).toHaveLength(1);
    expect(media[0].remote_id).toBe("remote-123");
    expect(media[0].simulated).toBe(false);
  });
});
