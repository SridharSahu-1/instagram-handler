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
import sharp from "sharp";
import { connect, migrate, type Database } from "../lib/db";
import { saveBrand, brandSchema } from "../lib/content/brand";
import { generateIdea } from "../lib/content/generate";
import { requestProduction, produceImages } from "../lib/media/production";
import { getAsset, assetBytes } from "../lib/media/store";
import { renderSlide, validateImage } from "../lib/media/images";
import { outputMedia } from "../lib/media/gemini";
import { handleTelegram } from "../lib/telegram/bot";
import { produceReel } from "../lib/media/reels";
let db: Database;
const brand = brandSchema.parse({
  niche: "Practical tools",
  audience: "Developers who want useful examples",
  language: "English",
  timezone: "UTC",
  pillars: ["Original examples"],
});
describe("image production", () => {
  beforeAll(async () => {
    db = await connect("pglite:");
    await migrate(db);
  });
  beforeEach(async () => {
    vi.stubEnv("SESSION_SECRET", "media-test-key-with-at-least-32-characters");
    vi.stubEnv(
      "TOKEN_ENCRYPTION_KEY",
      "media-test-key-with-at-least-32-characters",
    );
    vi.stubEnv("OWNER_PASSWORD", "testing-password");
    vi.stubEnv("PROVIDER_MODE", "mock");
    await db.exec(
      "TRUNCATE jobs,accounts,drafts,ideas,content_revisions,approvals,scheduled_posts,publish_attempts,published_media,telegram_actions,assets,settings CASCADE",
    );
    await saveBrand(db, brand);
    await db.query(
      "INSERT INTO accounts(id,username,mode) VALUES('account','studio','mock')",
    );
  });
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });
  afterAll(async () => {
    await db.close();
  });
  it("renders a real JPEG with exact dimensions and rejects overly dense copy", async () => {
    const bytes = await renderSlide({
      brand,
      slide: {
        title: "An original idea",
        body: "One useful example, explained clearly.",
      },
      index: 0,
      total: 1,
      fixture: true,
    });
    const metadata = await validateImage(bytes);
    expect(metadata).toMatchObject({
      format: "jpeg",
      width: 1080,
      height: 1350,
    });
    expect(bytes.length).toBeGreaterThan(10000);
    await expect(
      renderSlide({
        brand,
        slide: { title: "x ".repeat(100), body: "valid body" },
        index: 0,
        total: 1,
      }),
    ).rejects.toThrow(/dense/);
    expect(
      (await sharp(bytes).stats()).channels.some((c) => c.stdev > 10),
    ).toBe(true);
  });
  it("renders free-tier images with templates without calling a paid image provider", async () => {
    const id = await generateIdea(db, "A free template explanation", "image");
    await db.query(
      "UPDATE ideas SET state='concept_selected',brief=brief||'{\"chosen\":0}'::jsonb WHERE id=$1",
      [id],
    );
    await requestProduction(db, id, "account");
    vi.stubEnv("PROVIDER_MODE", "live");
    vi.stubEnv("GEMINI_FREE_TIER_ONLY", "1");
    const remote = vi.fn();
    vi.stubGlobal("fetch", remote);
    await produceImages(db, id, "account", async () => {});
    expect(
      await db.query("SELECT id FROM drafts WHERE idea_id=$1", [id]),
    ).toHaveLength(1);
    expect(remote).not.toHaveBeenCalled();
  });
  it("renders a carousel into a reviewable draft and reuses assets on replay", async () => {
    const id = await generateIdea(
      db,
      "One concrete original workflow",
      "carousel",
    );
    await expect(requestProduction(db, id, "account")).rejects.toThrow(
      /Select/,
    );
    await db.query(
      "UPDATE ideas SET state='concept_selected',brief=brief||'{\"chosen\":0}'::jsonb WHERE id=$1",
      [id],
    );
    await requestProduction(db, id, "account");
    await produceImages(db, id, "account", async () => {});
    const [draft] = await db.query<{
      state: string;
      manifest: string[];
      brief: { fixture: boolean };
    }>("SELECT * FROM drafts WHERE idea_id=$1", [id]);
    expect(draft.state).toBe("final_review");
    expect(draft.brief.fixture).toBe(true);
    expect(draft.manifest).toHaveLength(3);
    for (const assetId of draft.manifest)
      expect(
        await validateImage(await assetBytes(await getAsset(db, assetId))),
      ).toMatchObject({ width: 1080, height: 1350 });
    await produceImages(db, id, "account", async () => {});
    expect(
      await db.query("SELECT * FROM drafts WHERE idea_id=$1", [id]),
    ).toHaveLength(1);
    expect(await db.query("SELECT * FROM assets")).toHaveLength(3);
  });
  it("extracts documented provider output and rejects partial or empty generation", () => {
    const result = outputMedia(
      {
        id: "provider-1",
        status: "completed",
        steps: [
          {
            type: "model_output",
            content: [
              {
                type: "image",
                data: Buffer.from("generated").toString("base64"),
                mime_type: "image/jpeg",
              },
            ],
          },
        ],
      },
      "image",
    );
    expect(result.bytes.toString()).toBe("generated");
    expect(result.providerId).toBe("provider-1");
    expect(() =>
      outputMedia({ id: "p", status: "incomplete" }, "image"),
    ).toThrow(/complete/);
    expect(() =>
      outputMedia({ id: "p", status: "completed", steps: [] }, "image"),
    ).toThrow(/no generated/);
  });
  it("produces a full portrait Reel with cached audio, cover, and exactly one review draft", async () => {
    const id = await generateIdea(
      db,
      "A specific example for your next project",
      "reel",
    );
    await db.query(
      "UPDATE ideas SET state='concept_selected',brief=brief||'{\"chosen\":0}'::jsonb WHERE id=$1",
      [id],
    );
    await requestProduction(db, id, "account");
    await produceReel(db, id, "account", async () => {});
    const [draft] = await db.query<{
      manifest: string[];
      brief: { coverId: string; fixture: boolean };
    }>("SELECT * FROM drafts WHERE idea_id=$1", [id]);
    const video = await getAsset(db, draft.manifest[0]);
    expect(video.mime).toBe("video/mp4");
    expect(video.metadata).toMatchObject({
      width: 1080,
      height: 1920,
      fixture: true,
    });
    expect(video.metadata.audio).toContain("fixture tone");
    expect(draft.brief.coverId).toBeTruthy();
    const before = await db.query("SELECT id FROM assets");
    await produceReel(db, id, "account", async () => {});
    expect(await db.query("SELECT id FROM assets")).toHaveLength(before.length);
    expect(
      await db.query("SELECT id FROM drafts WHERE idea_id=$1", [id]),
    ).toHaveLength(1);
  }, 180000);
  it("ignores Telegram messages from a different owner or chat", async () => {
    vi.stubEnv("TELEGRAM_OWNER_ID", "100");
    vi.stubEnv("TELEGRAM_CHAT_ID", "200");
    const remote = vi.fn();
    vi.stubGlobal("fetch", remote);
    await handleTelegram(db, {
      message: { from: { id: 999 }, chat: { id: 200 }, text: "/pause" },
    });
    await handleTelegram(db, {
      message: { from: { id: 100 }, chat: { id: 999 }, text: "/pause" },
    });
    expect(
      await db.query("SELECT * FROM settings WHERE key='paused'"),
    ).toHaveLength(0);
    expect(remote).not.toHaveBeenCalled();
  });
});
