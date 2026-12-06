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
import sharp from "sharp";
import { connect, migrate, type Database } from "../lib/db";
import { saveBrand, brandSchema } from "../lib/content/brand";
import { generateIdea, type Idea } from "../lib/content/generate";
import { queueAutomatic } from "../lib/content/automatic";
import { runOne } from "../lib/jobs/runner";
import { renderQueuedIdea } from "../lib/jobs/render";
import { setPaused } from "../lib/content/drafts";
import { prepareAutomaticVisual } from "../lib/media/automatic-visuals";
import { getAsset } from "../lib/media/store";
import { searchStockFootage } from "../lib/media/automatic-footage";
import {
  visualUnits,
  visualBindings,
  missingVisuals,
} from "../lib/media/visual-policy";
import {
  allowedMediaUrl,
  searchStockPhotos,
  searchCommonsPhotos,
  downloadStockPhoto,
} from "../lib/media/stock-search";
vi.mock("../lib/content/free-text", () => ({ generateFreeJson: vi.fn() }));
import { generateFreeJson } from "../lib/content/free-text";
const jar = vi.hoisted(() => ({ get: vi.fn() }));
vi.mock("next/headers", () => ({ cookies: async () => jar }));
import { createSession } from "../lib/auth/session";
import { FreeProviderWait } from "../lib/content/free-provider-wait";
import { mockConcepts } from "../lib/content/generate";
import { POST } from "../app/api/generate/route";
const secret = "automatic-test-secret-at-least-32-characters";
const brand = brandSchema.parse({
  niche: "LOCAL AUTOMATIC FIXTURE",
  audience: "Isolated automation tests",
  language: "English",
  timezone: "UTC",
  pillars: ["Fixtures"],
});
let db: Database, photo: Buffer;
const stock = {
  id: "photo-one",
  title: "A real subject — TEST FIXTURE",
  creator: "FIXTURE AUTHOR",
  url: "https://live.staticflickr.com/fixture.jpg",
  foreign_landing_url: "https://www.flickr.com/photos/fixture/1",
  license: "by",
  license_version: "4.0",
  license_url: "https://creativecommons.org/licenses/by/4.0/",
  source: "flickr",
  width: 700,
  height: 1000,
};
const request = (body: unknown, origin = "https://studio.test") =>
  new Request("https://studio.test/api/generate", {
    method: "POST",
    headers: { origin, "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
describe("automatic generation without uploads", () => {
  beforeAll(async () => {
    db = await connect("pglite:");
    await migrate(db);
    photo = await sharp({
      create: { width: 700, height: 1000, channels: 3, background: "#334455" },
    })
      .jpeg()
      .toBuffer();
  });
  beforeEach(async () => {
    vi.stubEnv("SESSION_SECRET", secret);
    vi.stubEnv("TOKEN_ENCRYPTION_KEY", secret);
    vi.stubEnv("OWNER_PASSWORD", "test-password-123");
    vi.stubEnv("PROVIDER_MODE", "mock");
    vi.stubEnv("MEDIA_STORAGE", "local");
    vi.stubEnv("VERCEL", "0");
    vi.stubEnv("DRY_RUN", "1");
    vi.stubEnv("FREE_LLM_MODE", "0");
    vi.stubEnv("GEMINI_FREE_TIER_ONLY", "0");
    await db.exec(
      "TRUNCATE jobs,ideas,assets,accounts,drafts,settings CASCADE",
    );
    await saveBrand(db, brand);
    await db.query(
      "INSERT INTO accounts(id,username,mode) VALUES('automatic-fixture','LOCAL_FIXTURE','mock')",
    );
    jar.get.mockReset();
    vi.mocked(generateFreeJson).mockReset();
    (globalThis as unknown as { instagramDb: Promise<Database> }).instagramDb =
      Promise.resolve(db);
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: string | URL) => {
        const url = String(input);
        if (url.startsWith("https://api.openverse.org/"))
          return Response.json({ results: [stock] });
        if (url === stock.url)
          return new Response(new Uint8Array(photo), {
            headers: { "Content-Type": "image/jpeg" },
          });
        throw new Error("Unexpected outbound request in fixture test");
      }),
    );
  });
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });
  afterAll(async () => {
    await db.close();
    delete (globalThis as unknown as { instagramDb?: Promise<Database> })
      .instagramDb;
  });
  it("rejects anonymous and cross-origin generation before starting work", async () => {
    expect(
      (await POST(request({ mode: "continue", jobId: randomUUID() }))).status,
    ).toBe(401);
    jar.get.mockReturnValue({ value: await createSession(secret) });
    expect(
      (
        await POST(
          request(
            { mode: "continue", jobId: randomUUID() },
            "https://attacker.test",
          ),
        )
      ).status,
    ).toBe(403);
    expect((await POST(request({ mode: "publish" }))).status).toBe(400);
    expect(await db.query("SELECT id FROM jobs")).toHaveLength(0);
  });
  it("honors pause and refuses paid-mode automatic generation", async () => {
    const input = {
      requestId: randomUUID(),
      topic: "LOCAL FIXTURE",
      format: "image" as const,
      accountId: "automatic-fixture",
    };
    await setPaused(db, true);
    await expect(queueAutomatic(db, input)).rejects.toThrow(/paused/);
    await setPaused(db, false);
    vi.stubEnv("PROVIDER_MODE", "live");
    await expect(queueAutomatic(db, input)).rejects.toThrow(/free model/);
  });
  it("saves research and a stable generation ID across a free-provider wait", async () => {
    vi.stubEnv("PROVIDER_MODE", "live");
    vi.stubEnv("FREE_LLM_MODE", "1");
    vi.stubEnv("GEMINI_FREE_TIER_ONLY", "1");
    const topic = "LOCAL FIXTURE saved research",
      source = {
        title: "Fixture evidence",
        url: "https://en.wikipedia.org/wiki/Fixture",
        excerpt:
          "A source-backed local fixture explanation. This isolated background text is deliberately long enough to pass the source-length requirement and contains no live account observations.",
        retrievedAt: new Date().toISOString(),
        fixture: false,
      };
    const remote = vi.fn(async () =>
      Response.json({
        query: {
          pages: {
            1: {
              title: source.title,
              fullurl: source.url,
              extract: source.excerpt,
            },
          },
        },
      }),
    );
    vi.stubGlobal("fetch", remote);
    const concept = mockConcepts(topic, [source], "English")[0];
    vi.mocked(generateFreeJson)
      .mockRejectedValueOnce(new FreeProviderWait(new Date(Date.now() + 65000)))
      .mockImplementationOnce(async (_db, input) => ({
        value: input.parse({ concepts: [concept] }),
        provider: "gemini",
        model: "fixture-free-model",
        free: true,
      }));
    const jobId = await queueAutomatic(db, {
      requestId: randomUUID(),
      topic,
      format: "image",
      accountId: "automatic-fixture",
    });
    await runOne(db, ["automatic"], jobId);
    const [waiting] = await db.query<{
      status: string;
      payload: {
        preparation: { id: string; sources: unknown[] };
        freeProviderWaits: number;
      };
    }>("SELECT status,payload FROM jobs WHERE id=$1", [jobId]);
    expect(waiting.status).toBe("queued");
    expect(waiting.payload.preparation.sources).toHaveLength(1);
    expect(waiting.payload.freeProviderWaits).toBe(1);
    await runOne(db, ["automatic"], jobId);
    expect(vi.mocked(generateFreeJson)).toHaveBeenCalledTimes(1);
    await db.query(
      "UPDATE jobs SET due_at=now()-interval '1 second' WHERE id=$1",
      [jobId],
    );
    await runOne(db, ["automatic"], jobId);
    expect(remote).toHaveBeenCalledTimes(1);
    const ideas = await db.query<{ id: string }>("SELECT id FROM ideas");
    expect(ideas).toEqual([{ id: waiting.payload.preparation.id }]);
  });
  it("bounds saved provider retries without losing a selected concept", async () => {
    const id = await generateIdea(
      db,
      "LOCAL FIXTURE bounded provider wait",
      "image",
    );
    await db.query(
      "UPDATE ideas SET mock=false,state='concept_selected',brief=brief||'{\"chosen\":0}'::jsonb WHERE id=$1",
      [id],
    );
    vi.mocked(generateFreeJson).mockRejectedValue(new FreeProviderWait());
    const jobId = await queueAutomatic(db, {
      requestId: randomUUID(),
      topic: "LOCAL FIXTURE bounded provider wait",
      format: "image",
      accountId: "automatic-fixture",
      ideaId: id,
    });
    for (let i = 0; i < 5; i++) {
      await db.query(
        "UPDATE jobs SET due_at=now()-interval '1 second' WHERE id=$1",
        [jobId],
      );
      await runOne(db, ["automatic"], jobId);
    }
    const [job] = await db.query<{ status: string; error: string }>(
      "SELECT status,error FROM jobs WHERE id=$1",
      [jobId],
    );
    expect(job.status).toBe("failed");
    expect(job.error).toContain("four saved retries");
    expect(
      (
        await db.query<{ state: string }>(
          "SELECT state FROM ideas WHERE id=$1",
          [id],
        )
      )[0].state,
    ).toBe("concept_selected");
    expect(vi.mocked(generateFreeJson)).toHaveBeenCalledTimes(5);
    expect(await db.query("SELECT * FROM published_media")).toHaveLength(0);
  });
  it.each(["image", "carousel", "reel"] as const)(
    "prepares and renders an automatic %s fixture with no uploaded media or publication",
    async (format) => {
      const input = {
        requestId: randomUUID(),
        topic: `LOCAL FIXTURE automatic ${format}`,
        format,
        accountId: "automatic-fixture",
      };
      const jobId = await queueAutomatic(db, input);
      expect(await queueAutomatic(db, input)).toBe(jobId);
      await runOne(db, ["automatic"], jobId);
      const [job] = await db.query<{ payload: { ideaId: string } }>(
        "SELECT payload FROM jobs WHERE id=$1",
        [jobId],
      );
      if (format === "reel") {
        const [idea] = await db.query<Idea>("SELECT * FROM ideas WHERE id=$1", [
          job.payload.ideaId,
        ]);
        idea.concepts[0].narration =
          "A local fixture explains one useful practical idea. This simple example keeps the important limitations visible.";
        await db.query("UPDATE ideas SET concepts=$2::jsonb WHERE id=$1", [
          idea.id,
          JSON.stringify(idea.concepts),
        ]);
      }
      await runOne(db, ["automatic"], jobId);
      const result = await renderQueuedIdea(db, job.payload.ideaId);
      expect(result.status).toBe("completed");
      expect("draftId" in result && result.draftId).toBeTruthy();
      expect(await db.query("SELECT * FROM approvals")).toHaveLength(0);
      expect(await db.query("SELECT id FROM scheduled_posts")).toHaveLength(0);
      expect(await db.query("SELECT id FROM published_media")).toHaveLength(0);
      expect(vi.mocked(generateFreeJson)).not.toHaveBeenCalled();
    },
    180000,
  );
  it("filters license/host metadata and blocks SSRF before downloading", async () => {
    for (const value of [
      "http://127.0.0.1/test",
      "https://127.0.0.1/test",
      "https://live.staticflickr.com.attacker.test/a",
      "https://user@live.staticflickr.com/a",
      "https://live.staticflickr.com:444/a",
    ])
      expect(allowedMediaUrl(value)).toBe(false);
    const rows = await searchStockPhotos("fixture photo");
    expect(rows).toHaveLength(1);
    const before = vi.mocked(fetch).mock.calls.length;
    await expect(
      downloadStockPhoto({ ...rows[0], url: "https://127.0.0.1/a" }),
    ).rejects.toThrow(/Untrusted/);
    expect(vi.mocked(fetch).mock.calls.length).toBe(before);
    vi.mocked(fetch).mockResolvedValueOnce(
      Response.json({
        results: [
          { ...stock, license: "by-nc" },
          { ...stock, url: "https://localhost/private" },
        ],
      }),
    );
    expect(await searchStockPhotos("fixture photo")).toEqual([]);
  });
  it("uses licensed Commons photographs when Openverse is unavailable and excludes unsafe or unlicensed files", async () => {
    const info = {
      url: "https://upload.wikimedia.org/fixture.jpg",
      descriptionurl: "https://commons.wikimedia.org/wiki/File:Fixture.jpg",
      mime: "image/jpeg",
      width: 900,
      height: 700,
      extmetadata: {
        Artist: { value: "<b>FIXTURE AUTHOR</b>" },
        LicenseShortName: { value: "CC BY 4.0" },
        LicenseUrl: { value: "http://creativecommons.org/licenses/by/4.0/" },
      },
    };
    vi.mocked(fetch).mockImplementation(async (input) => {
      if (String(input).startsWith("https://api.openverse.org/"))
        return new Response("", { status: 429 });
      return Response.json({
        query: {
          pages: [
            { pageid: 1, title: "File:Fixture.jpg", imageinfo: [info] },
            {
              pageid: 2,
              title: "File:Unknown.jpg",
              imageinfo: [{ ...info, extmetadata: {} }],
            },
            {
              pageid: 3,
              title: "File:Unsafe.jpg",
              imageinfo: [{ ...info, url: "https://localhost/a" }],
            },
            {
              pageid: 4,
              title: "File:Drawing.svg",
              imageinfo: [{ ...info, mime: "image/svg+xml" }],
            },
            {
              pageid: 5,
              title: "File:Small.jpg",
              imageinfo: [{ ...info, width: 200 }],
            },
            {
              pageid: 6,
              title: "File:Restricted.jpg",
              imageinfo: [
                {
                  ...info,
                  extmetadata: {
                    ...info.extmetadata,
                    LicenseUrl: {
                      value: "https://creativecommons.org/licenses/by-nc/4.0/",
                    },
                  },
                },
              ],
            },
          ],
        },
      });
    });
    const photos = await searchStockPhotos("fixture equations");
    expect(photos).toHaveLength(1);
    expect(photos[0]).toMatchObject({
      id: "commons:1",
      creator: "FIXTURE AUTHOR",
      licenseUrl: "https://creativecommons.org/licenses/by/4.0/",
      provider: "wikimedia",
    });
    expect(await searchCommonsPhotos("fixture equations")).toHaveLength(1);
  });
  it("only accepts licensed moving sources from the Wikimedia media host", async () => {
    const video = {
      descriptionurl:
        "https://commons.wikimedia.org/wiki/File:Walking_Fixture.webm",
      mime: "video/webm",
      derivatives: [
        {
          src: "https://upload.wikimedia.org/fixture.webm",
          type: "video/webm; codecs=vp9",
          height: 480,
          width: 854,
        },
      ],
      extmetadata: {
        Artist: { value: "Fixture author" },
        LicenseShortName: { value: "CC BY 4.0" },
        LicenseUrl: { value: "https://creativecommons.org/licenses/by/4.0/" },
      },
    };
    vi.mocked(fetch).mockResolvedValueOnce(
      Response.json({
        query: {
          pages: [
            {
              pageid: 1,
              title: "File:Walking Fixture.webm",
              videoinfo: [video],
            },
            {
              pageid: 2,
              title: "File:Uncredited.webm",
              videoinfo: [{ ...video, extmetadata: {} }],
            },
            {
              pageid: 3,
              title: "File:Wrong host.webm",
              videoinfo: [
                {
                  ...video,
                  derivatives: [
                    {
                      ...video.derivatives[0],
                      src: "https://127.0.0.1/private",
                    },
                  ],
                },
              ],
            },
          ],
        },
      }),
    );
    expect(await searchStockFootage("cat walking")).toEqual([
      expect.objectContaining({
        id: "commons-video:1",
        creator: "Fixture author",
        license: "CC BY 4.0",
      }),
    ]);
  });

  it("plans, checks and saves a real generated animation as a private scene using a mocked vision provider", async () => {
    const id = await generateIdea(
      db,
      "LOCAL FIXTURE original cat animation",
      "reel",
      [],
      undefined,
      true,
      undefined,
      {
        targetSeconds: 15,
        visualStyle: "animated_cat",
      },
    );
    const [idea] = await db.query<Idea>("SELECT * FROM ideas WHERE id=$1", [
      id,
    ]);
    const narration = [
      "A little ginger cat jumps over leaves in the garden.",
      "After landing, the ginger cat walks to a sheltered spot.",
    ];
    idea.mock = false;
    idea.state = "concept_selected";
    idea.brief.chosen = 0;
    idea.concepts[0].narration = narration.join(" ");
    idea.concepts[0].subtitleSegments = narration.map((spoken) => ({
      spoken,
      caption: spoken,
    }));
    await db.query(
      "UPDATE ideas SET mock=false,state='concept_selected',brief=$2::jsonb,concepts=$3::jsonb WHERE id=$1",
      [id, JSON.stringify(idea.brief), JSON.stringify(idea.concepts)],
    );
    const units = visualUnits(idea, brand);
    vi.mocked(generateFreeJson).mockImplementation(async (_db, input) => ({
      provider: "gemini",
      model: "mock-animation-review",
      free: true,
      value: input.parse(
        input.images
          ? {
              matches: true,
              subject: "Ginger cat jumping near leaves in a garden",
              reason: "Fixture response to actual rendered frames",
            }
          : {
              shots: units.map((unit, index) => ({
                key: unit.key,
                kind: "animated_cat",
                query: "cat animation",
                alternate: "cat story",
                animation: {
                  location: "garden",
                  action: index === 0 ? "jump" : "walk",
                  rain: false,
                  prop: "leaf",
                },
              })),
            },
      ),
    }));
    expect(await prepareAutomaticVisual(db, idea, async () => {})).toBe(false);
    const [saved] = await db.query<Idea>("SELECT * FROM ideas WHERE id=$1", [
      id,
    ]);
    const bindings = visualBindings(saved);
    expect(bindings).toHaveLength(1);
    expect(bindings[0]).toMatchObject({
      key: units[0].key,
      reviewer: "automatic",
    });
    expect(await getAsset(db, bindings[0].assetId)).toMatchObject({
      mime: "video/mp4",
      metadata: {
        provenance: "generated",
        mediaKind: "character_animation",
        privateOriginal: true,
      },
    });
    expect(vi.mocked(generateFreeJson).mock.calls[1][1].images?.[0]).toMatch(
      /^data:image\/jpeg;base64,/,
    );
  });

  it("distinguishes a free source outage from an empty search", async () => {
    vi.mocked(fetch).mockResolvedValue(new Response("", { status: 503 }));
    await expect(searchStockPhotos("fixture")).rejects.toThrow(
      /sources are temporarily unavailable/,
    );
  });
  it("inspects actual image bytes, preserves attribution and labels machine review honestly", async () => {
    const id = await generateIdea(
      db,
      "LOCAL FIXTURE photograph matching",
      "image",
    );
    await db.query(
      "UPDATE ideas SET mock=false,state='concept_selected',brief=brief||'{\"chosen\":0}'::jsonb WHERE id=$1",
      [id],
    );
    const [idea] = await db.query<Idea>("SELECT * FROM ideas WHERE id=$1", [
      id,
    ]);
    const units = visualUnits(idea, brand);
    vi.mocked(generateFreeJson).mockImplementation(async (_db, input) => ({
      value: input.parse(
        input.images
          ? {
              choice: 0,
              matches: true,
              photographic: true,
              subject: "Fixture photographic subject",
              reason: "Only a mocked review for this isolated test",
            }
          : input.maxTokens === 400
            ? { query: "simpler fixture", alternate: "other fixture" }
            : {
                shots: units.map((u) => ({
                  key: u.key,
                  query: "fixture photograph",
                  alternate: "fixture scene",
                })),
              },
      ),
      provider: "gemini",
      model: "gemini-3.5-flash-lite",
      free: true,
    }));
    expect(await prepareAutomaticVisual(db, idea, async () => {})).toBe(true);
    const [saved] = await db.query<Idea>("SELECT * FROM ideas WHERE id=$1", [
      id,
    ]);
    expect(visualBindings(saved)[0]).toMatchObject({
      reviewer: "automatic",
      reviewModel: "gemini-3.5-flash-lite",
    });
    expect(missingVisuals(saved, brand)).toHaveLength(0);
    expect(vi.mocked(generateFreeJson).mock.calls[1][1].images?.[0]).toMatch(
      /^data:image\/jpeg;base64,/,
    );
    const [asset] = await db.query<{
      metadata: { stock: { licenseUrl: string }; illustrative: boolean };
    }>("SELECT metadata FROM assets WHERE id=$1", [
      visualBindings(saved)[0].assetId,
    ]);
    expect(asset.metadata.stock.licenseUrl).toBe(stock.license_url);
    expect(asset.metadata.illustrative).toBe(true);
    const jobId = await queueAutomatic(db, {
      requestId: randomUUID(),
      topic: idea.topic,
      format: "image",
      accountId: "automatic-fixture",
      ideaId: id,
    });
    await runOne(db, ["automatic"], jobId);
    const rendered = await renderQueuedIdea(db, id);
    expect(rendered.status).toBe("completed");
    const [draft] = await db.query<{ caption: string }>(
      "SELECT caption FROM drafts WHERE idea_id=$1",
      [id],
    );
    expect(draft.caption).toContain(stock.creator);
    expect(draft.caption).toContain(stock.license_url);
    expect(draft.caption).toContain(stock.foreign_landing_url);
    saved.concepts[0].hook = "A changed sentence needing new imagery";
    expect(missingVisuals(saved, brand)).toHaveLength(1);
  });
  it("compares three candidates in one bounded image and stores the chosen original", async () => {
    const id = await generateIdea(
      db,
      "LOCAL FIXTURE contact sheet selection",
      "image",
    );
    await db.query(
      "UPDATE ideas SET mock=false,state='concept_selected',brief=brief||'{\"chosen\":0}'::jsonb WHERE id=$1",
      [id],
    );
    const [idea] = await db.query<Idea>("SELECT * FROM ideas WHERE id=$1", [
        id,
      ]),
      units = visualUnits(idea, brand);
    vi.mocked(fetch).mockImplementation(async (input) =>
      String(input).includes("api.openverse.org")
        ? Response.json({
            results: [0, 1, 2].map((index) => ({
              ...stock,
              id: `fixture-${index}`,
              foreign_landing_url: `https://www.flickr.com/photos/fixture/${index}`,
              url: `https://live.staticflickr.com/fixture-${index}.jpg`,
            })),
          })
        : String(input).includes("commons.wikimedia.org")
          ? Response.json({ query: { pages: [] } })
          : new Response(new Uint8Array(photo)),
    );
    vi.mocked(generateFreeJson).mockImplementation(async (_db, input) => ({
      value: input.parse(
        input.images
          ? {
              choice: 2,
              photographic: true,
              matches: true,
              subject: "Third exact fixture subject",
              reason: "Mocked comparison of numbered candidates",
            }
          : {
              shots: units.map((unit) => ({
                key: unit.key,
                query: "fixture subject",
                alternate: "fixture object",
              })),
            },
      ),
      provider: "gemini",
      model: "fixture-vision",
      free: true,
    }));
    expect(await prepareAutomaticVisual(db, idea, async () => {})).toBe(true);
    const review = vi
      .mocked(generateFreeJson)
      .mock.calls.find(([, input]) => input.images)?.[1];
    expect(review?.images).toHaveLength(1);
    expect(review?.images?.[0].length).toBeLessThan(1000000);
    const [saved] = await db.query<Idea>("SELECT * FROM ideas WHERE id=$1", [
      id,
    ]);
    const [asset] = await db.query<{ metadata: { stock: { id: string } } }>(
      "SELECT metadata FROM assets WHERE id=$1",
      [visualBindings(saved)[0].assetId],
    );
    expect(asset.metadata.stock.id).toBe("fixture-2");
  });
  it("stops when a model rejects every candidate instead of substituting irrelevant media", async () => {
    const id = await generateIdea(
      db,
      "LOCAL FIXTURE rejects bad matches",
      "image",
    );
    await db.query(
      "UPDATE ideas SET mock=false,state='concept_selected',brief=brief||'{\"chosen\":0}'::jsonb WHERE id=$1",
      [id],
    );
    const [idea] = await db.query<Idea>("SELECT * FROM ideas WHERE id=$1", [
      id,
    ]);
    const units = visualUnits(idea, brand);
    vi.mocked(generateFreeJson).mockImplementation(async (_db, input) => ({
      value: input.parse(
        input.images
          ? {
              choice: -1,
              matches: false,
              photographic: true,
              subject: "",
              reason: "Not related to the statement",
            }
          : input.maxTokens === 400
            ? { query: "simpler fixture", alternate: "other fixture" }
            : {
                shots: units.map((u) => ({
                  key: u.key,
                  query: "fixture photograph",
                  alternate: "fixture scene",
                })),
              },
      ),
      provider: "gemini",
      model: "gemini-3.5-flash-lite",
      free: true,
    }));
    await expect(
      prepareAutomaticVisual(db, idea, async () => {}),
    ).rejects.toThrow(/Trying simpler photo searches/);
    const [saved] = await db.query<Idea>("SELECT * FROM ideas WHERE id=$1", [
      id,
    ]);
    await expect(
      prepareAutomaticVisual(db, saved, async () => {}),
    ).rejects.toThrow(/verified matching photograph/);
    expect(visualBindings(saved)).toHaveLength(0);
  });
  it("checkpoints simpler queries after empty catalogs and resumes with actual image review", async () => {
    const id = await generateIdea(db, "LOCAL FIXTURE search recovery", "image");
    await db.query(
      "UPDATE ideas SET mock=false,state='concept_selected',brief=brief||'{\"chosen\":0}'::jsonb WHERE id=$1",
      [id],
    );
    const load = async () =>
      (await db.query<Idea>("SELECT * FROM ideas WHERE id=$1", [id]))[0];
    const idea = await load(),
      units = visualUnits(idea, brand);
    vi.mocked(generateFreeJson).mockImplementation(async (_db, input) => ({
      value: input.parse(
        input.images
          ? {
              choice: 0,
              matches: true,
              photographic: true,
              subject: "Matching fixture",
              reason: "Mocked actual-pixel review",
            }
          : input.maxTokens === 400
            ? { query: "simple fixture", alternate: "fixture object" }
            : {
                shots: units.map((u) => ({
                  key: u.key,
                  query: "overly specific fixture",
                  alternate: "restrictive fixture",
                })),
              },
      ),
      provider: "gemini",
      model: "gemini-3.5-flash-lite",
      free: true,
    }));
    vi.mocked(fetch).mockImplementation(async () =>
      Response.json({ results: [] }),
    );
    await expect(
      prepareAutomaticVisual(db, idea, async () => {}),
    ).rejects.toThrow(/Trying simpler photo searches/);
    const saved = await load();
    expect(saved.brief.automaticVisualRecovery).toMatchObject({
      [units[0].key]: { query: "simple fixture" },
    });
    const callsBefore = vi.mocked(fetch).mock.calls.length;
    vi.mocked(fetch).mockImplementation(async (input) =>
      String(input).startsWith("https://api.openverse.org/")
        ? Response.json({ results: [stock] })
        : String(input) === stock.url
          ? new Response(new Uint8Array(photo))
          : Response.json({ query: { pages: [] } }),
    );
    expect(await prepareAutomaticVisual(db, saved, async () => {})).toBe(true);
    const searchUrls = vi
      .mocked(fetch)
      .mock.calls.slice(callsBefore)
      .map(([url]) => String(url))
      .filter((url) => url.includes("api.openverse.org"));
    expect(searchUrls).toHaveLength(1);
    expect(new URL(searchUrls[0]).searchParams.get("q")).toBe("simple fixture");
    expect(visualBindings(await load())).toHaveLength(1);
    expect(
      vi
        .mocked(generateFreeJson)
        .mock.calls.filter(([, input]) => input.images?.length),
    ).toHaveLength(1);
  });
  it("paces Groq image checks, checkpoints rejections and exposes the saved retry time", async () => {
    const id = await generateIdea(
      db,
      "LOCAL FIXTURE paced free review",
      "image",
    );
    await db.query(
      "UPDATE ideas SET mock=false,state='concept_selected',brief=brief||'{\"chosen\":0}'::jsonb WHERE id=$1",
      [id],
    );
    const load = async () =>
      (await db.query<Idea>("SELECT * FROM ideas WHERE id=$1", [id]))[0];
    const idea = await load(),
      units = visualUnits(idea, brand);
    let checks = 0;
    vi.mocked(generateFreeJson).mockImplementation(async (_db, input) => ({
      value: input.parse(
        input.images
          ? ++checks === 1
            ? {
                choice: -1,
                matches: false,
                photographic: true,
                subject: "",
                reason: "Unrelated fixture subject",
              }
            : {
                choice: 0,
                matches: true,
                photographic: true,
                subject: "Matching fixture",
                reason: "Mocked exact-image review",
              }
          : {
              shots: units.map((u) => ({
                key: u.key,
                query: "first fixture",
                alternate: "second fixture",
              })),
            },
      ),
      provider: "groq",
      model: "qwen/qwen3.8-27b",
      free: true,
    }));
    const before = Date.now();
    const error = await prepareAutomaticVisual(db, idea, async () => {}).catch(
      (e) => e,
    );
    expect(error.message).toMatch(/free image-review quota/);
    expect(error.retryAt.getTime()).toBeGreaterThanOrEqual(before + 65000);
    const count = vi.mocked(fetch).mock.calls.length;
    expect(await prepareAutomaticVisual(db, await load(), async () => {})).toBe(
      true,
    );
    const nextSearches = vi
      .mocked(fetch)
      .mock.calls.slice(count)
      .map(([url]) => String(url))
      .filter((url) => url.includes("api.openverse.org"));
    expect(nextSearches).toHaveLength(1);
    expect(new URL(nextSearches[0]).searchParams.get("q")).toBe(
      "second fixture",
    );
    const jobId = await queueAutomatic(db, {
      requestId: randomUUID(),
      topic: idea.topic,
      format: "image",
      accountId: "automatic-fixture",
      ideaId: id,
    });
    await db.query(
      "UPDATE jobs SET due_at=now()+interval '65 seconds' WHERE id=$1",
      [jobId],
    );
    jar.get.mockReturnValue({ value: await createSession(secret) });
    const response = await POST(request({ mode: "continue", jobId }));
    const result = await response.json();
    expect(result.status).toBe("queued");
    expect(result.retryAfterMs).toBeGreaterThan(60000);
    expect(result.message).toMatch(/Waiting for free provider capacity/);
  });
  it("rechecks an existing licensed photograph for each new scene instead of demanding another file", async () => {
    const id = await generateIdea(
      db,
      "LOCAL FIXTURE reuse a matching subject",
      "carousel",
    );
    await db.query(
      "UPDATE ideas SET mock=false,state='concept_selected',brief=brief||'{\"chosen\":0}'::jsonb WHERE id=$1",
      [id],
    );
    const load = async () =>
      (await db.query<Idea>("SELECT * FROM ideas WHERE id=$1", [id]))[0];
    const idea = await load(),
      units = visualUnits(idea, brand);
    vi.mocked(generateFreeJson).mockImplementation(async (_db, input) => ({
      value: input.parse(
        input.images
          ? {
              choice: 0,
              matches: true,
              photographic: true,
              subject: "The same relevant fixture subject",
              reason: "Mocked image inspection for this exact scene",
            }
          : {
              shots: units.map((u) => ({
                key: u.key,
                query: "fixture photograph",
                alternate: "fixture scene",
              })),
            },
      ),
      provider: "gemini",
      model: "gemini-3.5-flash-lite",
      free: true,
    }));
    expect(await prepareAutomaticVisual(db, idea, async () => {})).toBe(false);
    const first = visualBindings(await load())[0];
    vi.mocked(fetch).mockResolvedValueOnce(Response.json({ results: [] }));
    expect(await prepareAutomaticVisual(db, await load(), async () => {})).toBe(
      false,
    );
    const bindings = visualBindings(await load());
    expect(bindings).toHaveLength(2);
    expect(bindings[1].assetId).toBe(first.assetId);
    expect(bindings[1].key).not.toBe(first.key);
    const reviewCalls = vi
      .mocked(generateFreeJson)
      .mock.calls.filter(([, input]) => input.images?.length);
    expect(JSON.parse(reviewCalls[1][1].messages[1].content)).toMatchObject({
      topic: idea.topic,
      previousSentence: units[0].reference,
    });
    expect(
      vi
        .mocked(generateFreeJson)
        .mock.calls.filter(([, input]) => input.images?.length),
    ).toHaveLength(2);
    vi.mocked(fetch).mockResolvedValueOnce(Response.json({ results: [] }));
    expect(await prepareAutomaticVisual(db, await load(), async () => {})).toBe(
      true,
    );
    const completed = visualBindings(await load());
    expect(completed).toHaveLength(3);
    expect(new Set(completed.map((b) => b.assetId)).size).toBe(1);
  });
});
