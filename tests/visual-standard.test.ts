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
import { randomUUID } from "node:crypto";
import { connect, migrate, type Database } from "../lib/db";
import { saveBrand, brandSchema } from "../lib/content/brand";
import { generateIdea, type Idea } from "../lib/content/generate";
import {
  visualUnits,
  saveVisualBinding,
  reviewedVisuals,
  productionStandard,
} from "../lib/media/visual-policy";
import { uploadVisual } from "../lib/media/visual-upload";
import { requestProduction, produceImages } from "../lib/media/production";
import { produceReel } from "../lib/media/reels";
import { getAsset } from "../lib/media/store";
import { fixtureWav } from "../lib/media/video";
import { geminiMedia } from "../lib/media/gemini";
vi.mock("../lib/media/gemini", () => ({ geminiMedia: vi.fn() }));
const brand = brandSchema.parse({
  niche: "LOCAL POLICY FIXTURE",
  audience: "Isolated policy tests, not a real account",
  language: "English",
  timezone: "UTC",
  pillars: ["Fixtures"],
});
let db: Database, photo: Buffer;
async function fixture(format: Idea["format"]) {
  const id = await generateIdea(
    db,
    `Fixture visual policy ${randomUUID()}`,
    format,
  );
  const [idea] = await db.query<Idea>("SELECT * FROM ideas WHERE id=$1", [id]);
  const concept = idea.concepts[0];
  concept.hook = "Sunlight has many colours";
  concept.payoff = "An illustrative science example for this test.";
  concept.slides = [
    { title: "Sunlight", body: "A test illustration of daylight." },
    {
      title: "Air scattering",
      body: "A second independently reviewed source.",
    },
  ];
  concept.subtitleSegments = [
    {
      spoken: "The daylight sun sends us white light.",
      caption: "The daylight sun sends us white light.",
    },
    {
      spoken: "The air scatters some blue light around.",
      caption: "The air scatters some blue light around.",
    },
    {
      spoken: "Our eyes see the daytime blue sky.",
      caption: "Our eyes see the daytime blue sky.",
    },
  ];
  concept.narration = concept.subtitleSegments.map((p) => p.spoken).join(" ");
  await db.query(
    "UPDATE ideas SET concepts=$2::jsonb,mock=false,state='concept_selected',brief=brief||'{\"chosen\":0}'::jsonb WHERE id=$1",
    [id, JSON.stringify(idea.concepts)],
  );
  return (await db.query<Idea>("SELECT * FROM ideas WHERE id=$1", [id]))[0];
}
async function source() {
  return uploadVisual(db, {
    bytes: photo,
    mime: "image/jpeg",
    provenance: "generated",
    credit: "LOCAL GENERATED FIXTURE",
    sourceUrl: "",
  });
}
async function bindAll(idea: Idea, assetId: string) {
  for (const unit of visualUnits(idea, brand))
    await saveVisualBinding(
      db,
      idea.id,
      unit.key,
      assetId,
      "Fixture illustration for this exact statement",
    );
}
describe("photographic default for all live content (isolated fixtures)", () => {
  beforeAll(async () => {
    db = await connect("pglite:");
    await migrate(db);
    photo = await sharp({
      create: { width: 700, height: 1000, channels: 3, background: "#265983" },
    })
      .composite([
        {
          input: Buffer.from(
            '<svg width="700" height="1000"><circle cx="480" cy="350" r="120" fill="#efdda0"/></svg>',
          ),
        },
      ])
      .jpeg()
      .toBuffer();
  });
  beforeEach(async () => {
    vi.stubEnv("SESSION_SECRET", "s".repeat(40));
    vi.stubEnv("TOKEN_ENCRYPTION_KEY", "k".repeat(40));
    vi.stubEnv("OWNER_PASSWORD", "test-password-123");
    vi.stubEnv("PROVIDER_MODE", "mock");
    vi.stubEnv("MEDIA_STORAGE", "local");
    vi.stubEnv("GEMINI_FREE_TIER_ONLY", "1");
    await db.exec(
      "TRUNCATE accounts,ideas,drafts,assets,settings,cost_subjects,cost_events CASCADE",
    );
    await saveBrand(db, brand);
    await db.query(
      "INSERT INTO accounts(id,username,mode) VALUES('policy-fixture','LOCAL_POLICY_FIXTURE','mock')",
    );
    vi.mocked(geminiMedia).mockReset();
    vi.mocked(geminiMedia).mockResolvedValue({
      bytes: fixtureWav(1),
      mime: "audio/wav",
      providerId: "fixture-only",
    });
  });
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });
  afterAll(() => db.close());
  it("blocks images, carousels and Reels without reviewed visuals before queueing or spending", async () => {
    for (const format of ["image", "carousel", "reel"] as const) {
      const idea = await fixture(format);
      await expect(
        requestProduction(db, idea.id, "policy-fixture"),
      ).rejects.toThrow(/Add and review/);
      expect(
        (await db.query<Idea>("SELECT * FROM ideas WHERE id=$1", [idea.id]))[0]
          .state,
      ).toBe("concept_selected");
    }
    expect(
      await db.query("SELECT id FROM jobs WHERE type='produce'"),
    ).toHaveLength(0);
    expect(geminiMedia).not.toHaveBeenCalled();
  });
  it("normalizes private source photos and requires source provenance", async () => {
    await expect(
      uploadVisual(db, {
        bytes: photo,
        mime: "image/jpeg",
        provenance: "licensed",
        credit: "Fixture owner",
        sourceUrl: "",
      }),
    ).rejects.toThrow(/source URL/);
    await expect(
      uploadVisual(db, {
        bytes: Buffer.from("<svg/>"),
        mime: "image/svg+xml",
        provenance: "generated",
        credit: "Fixture owner",
        sourceUrl: "",
      }),
    ).rejects.toThrow(/JPEG/);
    const id = await source();
    const asset = await getAsset(db, id);
    expect(asset.metadata).toMatchObject({
      visualSource: true,
      privateOriginal: true,
      provenance: "generated",
    });
    expect(asset.mime).toBe("image/jpeg");
  });
  it("invalidates visual approval after text edits and rejects stale form tokens", async () => {
    const idea = await fixture("image");
    const id = await source();
    await bindAll(idea, id);
    let current = (
      await db.query<Idea>("SELECT * FROM ideas WHERE id=$1", [idea.id])
    )[0];
    expect(await reviewedVisuals(db, current, brand)).toHaveLength(1);
    current.concepts[0].hook = "A changed scientific statement";
    await db.query("UPDATE ideas SET concepts=$2::jsonb WHERE id=$1", [
      idea.id,
      JSON.stringify(current.concepts),
    ]);
    current = (
      await db.query<Idea>("SELECT * FROM ideas WHERE id=$1", [idea.id])
    )[0];
    await expect(reviewedVisuals(db, current, brand)).rejects.toThrow(
      /Add and review/,
    );
    await expect(
      saveVisualBinding(
        db,
        idea.id,
        visualUnits(idea, brand)[0].key,
        id,
        "Fixture illustration",
      ),
    ).rejects.toThrow(/text changed/);
  });
  it("freezes the reviewed media when production is queued", async () => {
    const idea = await fixture("image");
    const id = await source();
    await bindAll(idea, id);
    await requestProduction(db, idea.id, "policy-fixture");
    await expect(
      saveVisualBinding(
        db,
        idea.id,
        visualUnits(idea, brand)[0].key,
        id,
        "Other object",
      ),
    ).rejects.toThrow(/before production/);
  });
  it("renders every carousel slide photographically with no paid image fallback", async () => {
    const idea = await fixture("carousel"),
      id = await source();
    await bindAll(idea, id);
    await requestProduction(db, idea.id, "policy-fixture");
    vi.stubEnv("PROVIDER_MODE", "live");
    await produceImages(db, idea.id, "policy-fixture", async () => {});
    const [draft] = await db.query<{
      manifest: string[];
      brief: Record<string, unknown>;
    }>("SELECT * FROM drafts WHERE idea_id=$1", [idea.id]);
    expect(draft.manifest).toHaveLength(2);
    expect(draft.brief.productionStandard).toBe(productionStandard);
    for (const item of draft.manifest) {
      const asset = await getAsset(db, item);
      expect(asset.metadata).toMatchObject({
        width: 1080,
        height: 1350,
        sourceAssetId: id,
        productionStandard,
      });
    }
    expect(geminiMedia).not.toHaveBeenCalled();
  });
  it("blocks a mismatched Earth subject for sunlight narration", async () => {
    for (const format of ["image", "carousel", "reel"] as const) {
      const idea = await fixture(format);
      await db.query(
        "UPDATE ideas SET topic='Why the sky is blue' WHERE id=$1",
        [idea.id],
      );
      idea.topic = "Why the sky is blue";
      const id = await source();
      await expect(
        saveVisualBinding(
          db,
          idea.id,
          visualUnits(idea, brand)[0].key,
          id,
          "Earth globe",
        ),
      ).rejects.toThrow(/does not match/);
    }
  });
  it("renders a live-policy Reel with reviewed photographs and native narration timing", async () => {
    const idea = await fixture("reel"),
      id = await source();
    await bindAll(idea, id);
    await requestProduction(db, idea.id, "policy-fixture");
    vi.stubEnv("PROVIDER_MODE", "live");
    await produceReel(db, idea.id, "policy-fixture", async () => {});
    const [draft] = await db.query<{ manifest: string[] }>(
      "SELECT manifest FROM drafts WHERE idea_id=$1",
      [idea.id],
    );
    const video = await getAsset(db, draft.manifest[0]);
    expect(video.metadata.duration).toBeCloseTo(3, 1);
    expect(video.metadata.visualStyle).toBe(
      "reviewed photographic scenes and clips",
    );
    expect(video.metadata.sceneTimeline).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ start: 0, end: 1, visualAssetId: id }),
      ]),
    );
    expect(geminiMedia).toHaveBeenCalledTimes(3);
  }, 180000);
  it("rejects an invalid later source clip before generating any narration", async () => {
    const idea = await fixture("reel"),
      id = await source();
    await bindAll(idea, id);
    const bad = Buffer.alloc(32);
    bad.write("ftyp", 4);
    const clip = await uploadVisual(db, {
      bytes: bad,
      mime: "video/mp4",
      provenance: "generated",
      credit: "INVALID FIXTURE CLIP",
      sourceUrl: "",
    });
    await saveVisualBinding(
      db,
      idea.id,
      visualUnits(idea, brand)[1].key,
      clip,
      "Fixture illustration",
    );
    await requestProduction(db, idea.id, "policy-fixture");
    vi.stubEnv("PROVIDER_MODE", "live");
    await expect(
      produceReel(db, idea.id, "policy-fixture", async () => {}),
    ).rejects.toThrow();
    expect(geminiMedia).not.toHaveBeenCalled();
  });
});
