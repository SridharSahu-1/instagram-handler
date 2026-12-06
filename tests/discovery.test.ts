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
import { connect, migrate, type Database } from "../lib/db";
import { brandSchema, saveBrand } from "../lib/content/brand";
import { rankSuggestions, similar } from "../lib/research/suggestions";
import { parseNews, publicTrends } from "../lib/research/public-trends";
import {
  discoverIdeas,
  suggestionById,
  readDiscovery,
} from "../lib/research/discovery";
import { generateIdea, type Idea } from "../lib/content/generate";
import type { Source } from "../lib/content/concepts";
const now = new Date("2026-11-08T12:00:00Z");
const brand = brandSchema.parse({
  niche: "AI developer tools",
  audience: "Developers building practical AI workflows",
  language: "English",
  timezone: "Asia/Kolkata",
  pillars: ["AI workflows", "Developer productivity"],
});
const story = (overrides: Partial<Source> = {}): Source => ({
  title: "AI workflow comparison for developers",
  url: "https://example.com/article",
  excerpt: "Compare two AI workflows with an original demonstration.",
  retrievedAt: now.toISOString(),
  publishedAt: new Date(now.getTime() - 4 * 3600000).toISOString(),
  publisher: "Hacker News",
  fixture: false,
  traction: { platform: "Hacker News", points: 250, comments: 60 },
  ...overrides,
});
describe("idea discovery evidence and ranking", () => {
  it("ranks relevant recent community traction, with hooks and formats but no Instagram claims", () => {
    const [c] = rankSuggestions(brand, [story()], [], now);
    expect(c.kind).toBe("trending");
    expect(c.format).toBe("carousel");
    expect(c.hook).toBeTruthy();
    expect(c.reasons.some((r) => r.includes("250 points"))).toBe(true);
    expect(c.limitations).toContain(
      "Community/news attention is not verified Instagram reach",
    );
    expect(c.score).toBeLessThanOrEqual(95);
  });
  it("does not use retrieval time as freshness or unknown engagement as observed traction", () => {
    const noDate = story({
      publishedAt: undefined,
      traction: undefined,
      publisher: "Publisher",
    });
    const c = rankSuggestions(brand, [noDate], [], now).find(
      (c) => c.sources.length,
    )!;
    expect(c.kind).toBe("potential");
    expect(c.limitations.some((l) => l.includes("date unavailable"))).toBe(
      true,
    );
    expect(
      rankSuggestions(
        brand,
        [story({ publishedAt: "2025-01-01T00:00:00Z" })],
        [],
        now,
      ).some((c) => c.sources.length),
    ).toBe(false);
  });
  it("filters unrelated topics, repeated ideas, and fixture trend claims", () => {
    expect(
      rankSuggestions(
        brand,
        [
          story({
            title: "A football match result",
            excerpt: "A sporting event",
            traction: undefined,
          }),
        ],
        [],
        now,
      ).some((c) => c.sources.length),
    ).toBe(false);
    expect(
      rankSuggestions(
        brand,
        [story()],
        ["AI workflow comparison for developers"],
        now,
      ).some((c) => c.sources.length),
    ).toBe(false);
    expect(
      rankSuggestions(brand, [story({ fixture: true })], [], now).filter(
        (c) => c.kind === "trending",
      ),
    ).toHaveLength(0);
    expect(
      similar("AI workflows for developers", "AI workflow for developer"),
    ).toBe(true);
  });
  it("offers concrete curiosity questions without synthetic 40-point filler", () => {
    const broad = {
      ...brand,
      niche: "Fun Hindi explainers",
      audience: "Curious everyday learners",
      pillars: [
        "Science and space",
        "Technology and AI",
        "Psychology and human behaviour",
        "History and culture",
      ],
    };
    const ideas = rankSuggestions(broad, [], [], now);
    expect(ideas.some((c) => c.topic.includes("recorded voice"))).toBe(true);
    expect(ideas.some((c) => c.pillar === "Technology and AI")).toBe(true);
    expect(
      ideas.every(
        (c) => c.topic.endsWith("?") && c.score === 0 && !c.sources.length,
      ),
    ).toBe(true);
    expect(ideas.some((c) => c.topic.includes("when using"))).toBe(false);
    expect(
      rankSuggestions(broad, [], [ideas[0].topic], now).some(
        (c) => c.topic === ideas[0].topic,
      ),
    ).toBe(false);
  });
  it("does not inject specialist community stories into a broad explainer audience", async () => {
    const remote = vi.fn(
      async (input: string) =>
        new Response(input ? "<rss><channel></channel></rss>" : ""),
    );
    vi.stubGlobal("fetch", remote);
    const broad = {
      ...brand,
      niche: "Fun Hindi explainers",
      audience: "Curious everyday learners",
      pillars: ["Science and space", "Technology and AI", "Psychology"],
    };
    await publicTrends(broad, undefined, now);
    expect(remote).toHaveBeenCalledTimes(3);
    expect(
      remote.mock.calls.every(([url]) =>
        String(url).includes("news.google.com"),
      ),
    ).toBe(true);
    vi.unstubAllGlobals();
  });
  it("keeps curiosity questions visible when many news stories are available", () => {
    const broad = {
      ...brand,
      niche: "Fun Hindi science explainers",
      audience: "Curious everyday learners",
      pillars: ["Science and space", "Technology and AI", "Psychology"],
    };
    const sources = Array.from({ length: 15 }, (_, index) =>
      story({
        title: `Science discovery subject${index}`,
        url: `https://example.com/article-${index}`,
        excerpt: `Science discovery subject${index}`,
        traction: undefined,
      }),
    );
    sources.push(
      story({
        title: "Six researchers win science foundation prizes",
        excerpt: "Science prizes",
        traction: undefined,
      }),
    );
    const ideas = rankSuggestions(broad, sources, [], now);
    expect(ideas).toHaveLength(12);
    expect(ideas.filter((c) => c.sources.length)).toHaveLength(6);
    expect(ideas[1].topic).toBe(
      "Why does your recorded voice sound different?",
    );
    expect(ideas.some((c) => c.topic.includes("foundation prizes"))).toBe(
      false,
    );
  });
  it("merges duplicated article evidence without losing traction or inflating publishers", () => {
    const candidates = rankSuggestions(
      brand,
      [story({ publisher: "News desk", traction: undefined }), story()],
      [],
      now,
    );
    const sourced = candidates.filter((c) => c.sources.length);
    expect(sourced).toHaveLength(1);
    expect(sourced[0].sources).toHaveLength(1);
    expect(sourced[0].sources[0].traction?.points).toBe(250);
    expect(
      sourced[0].reasons.some((r) => r.includes("distinct publishers")),
    ).toBe(false);
  });
  it("accepts dated RSS items and rejects malformed, old, or entity-expanding feeds", async () => {
    const xml = `<rss><channel><item><title><![CDATA[AI tools &amp; developer workflows]]></title><link>https://news.example.com/one</link><pubDate>Sun, 08 Nov 2026 09:00:00 GMT</pubDate><source url="https://publisher.example.com">Publisher</source><description><![CDATA[<b>Useful AI workflows</b>]]></description></item></channel></rss>`;
    const parsed = await parseNews(xml, now);
    expect(parsed).toHaveLength(1);
    expect(parsed[0].publishedAt).toBe("2026-11-08T09:00:00.000Z");
    expect(parsed[0].publisher).toBe("Publisher");
    expect(parsed[0].excerpt).not.toContain("<b>");
    expect(
      await parseNews(xml.replace("08 Nov 2026", "08 Nov 2025"), now),
    ).toHaveLength(0);
    await expect(
      parseNews(
        '<!DOCTYPE rss [<!ENTITY x SYSTEM "file:///secret">]><rss/>',
        now,
      ),
    ).rejects.toThrow(/Unsupported/);
  });
  it("retains successful provider results and explains unavailable providers", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: string) => {
        if (input.includes("news.google.com")) throw new Error("offline feed");
        if (input.endsWith("topstories.json")) return Response.json([1]);
        return Response.json({
          type: "story",
          title: "AI workflows for developers",
          url: "https://example.com/live",
          time: now.getTime() / 1000 - 3600,
          score: 200,
          descendants: 50,
        });
      }),
    );
    const result = await publicTrends(brand, undefined, now);
    expect(result.sources).toHaveLength(1);
    expect(result.sources[0].traction?.points).toBe(200);
    expect(result.warnings).toHaveLength(1);
    vi.unstubAllGlobals();
  });
});
describe("saved suggestions and concept handoff", () => {
  let db: Database;
  beforeAll(async () => {
    db = await connect("pglite:");
    await migrate(db);
  });
  beforeEach(async () => {
    vi.stubEnv("SESSION_SECRET", "discovery-test-secret-with-32-characters");
    vi.stubEnv(
      "TOKEN_ENCRYPTION_KEY",
      "discovery-test-secret-with-32-characters",
    );
    vi.stubEnv("OWNER_PASSWORD", "testing-password");
    vi.stubEnv("PROVIDER_MODE", "mock");
    await db.exec("TRUNCATE settings,ideas CASCADE");
    await saveBrand(db, brand);
  });
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });
  afterAll(async () => {
    await db.close();
  });
  it("provides useful evergreen choices before the first refresh, with no fabricated evidence", async () => {
    const fallback = rankSuggestions(brand, [], [])[0],
      candidate = await suggestionById(db, fallback.id);
    expect(candidate.kind).toBe("evergreen");
    expect(candidate.sources).toHaveLength(0);
  });
  it("makes demo discovery keyless and caches repeat refreshes", async () => {
    const network = vi.fn();
    vi.stubGlobal("fetch", network);
    const a = await discoverIdeas(db, { mode: "demo" }),
      b = await discoverIdeas(db, { mode: "demo" });
    expect(a.collectedAt).toBe(b.collectedAt);
    expect(network).not.toHaveBeenCalled();
    expect(a.mode).toBe("demo");
    expect(a.candidates.some((c) => c.kind === "trending")).toBe(false);
  });
  it("keeps live discovery independent of mock generation, including provider-outage honesty", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockRejectedValue(new Error("network unavailable")),
    );
    const feed = await discoverIdeas(db, { mode: "live" });
    expect(feed.mode).toBe("live");
    expect(feed.candidates.every((c) => c.kind === "evergreen")).toBe(true);
    expect(
      feed.warnings.some((w) => w.includes("No matching live evidence")),
    ).toBe(true);
  });
  it("invalidates suggestions when the audience changes or a shortlist expires", async () => {
    const feed = await discoverIdeas(db, { mode: "demo" }),
      candidate = feed.candidates.find((c) => c.kind === "demo")!;
    await db.query(
      "UPDATE settings SET value=$1::jsonb WHERE key='candidates'",
      [JSON.stringify({ ...feed, collectedAt: "2020-01-01T00:00:00Z" })],
    );
    await expect(suggestionById(db, candidate.id)).rejects.toThrow(/24 hours/);
    await saveBrand(db, {
      ...brand,
      niche: "Food and home cooking",
      pillars: ["Cooking"],
    });
    expect(await readDiscovery(db)).toBeNull();
    await expect(suggestionById(db, candidate.id)).rejects.toThrow();
  });
  it("does not keep an old live shortlist labeled as current trends", async () => {
    const feed = await discoverIdeas(db, { mode: "demo" });
    await db.query(
      "UPDATE settings SET value=$1::jsonb WHERE key='candidates'",
      [
        JSON.stringify({
          ...feed,
          mode: "live",
          collectedAt: new Date(Date.now() - 7 * 3600000).toISOString(),
        }),
      ],
    );
    expect(await readDiscovery(db)).toBeNull();
  });
  it("carries the selected evidence and creative direction into concept generation", async () => {
    const feed = await discoverIdeas(db, { mode: "demo" }),
      candidate = feed.candidates.find((c) => c.kind === "demo")!;
    const network = vi.fn();
    vi.stubGlobal("fetch", network);
    const id = await generateIdea(
      db,
      candidate.topic,
      candidate.format,
      candidate.sources,
      {
        hook: candidate.hook,
        angle: candidate.angle,
        score: candidate.score,
        kind: candidate.kind,
        reasons: candidate.reasons,
      },
    );
    const [idea] = await db.query<Idea>("SELECT * FROM ideas WHERE id=$1", [
      id,
    ]);
    expect(idea.concepts[0].hook).toBe(candidate.hook);
    expect(idea.source_pack[0].url).toBe(candidate.sources[0].url);
    expect(idea.brief.discovery).toMatchObject({ score: candidate.score });
    expect(idea.mock).toBe(true);
    expect(network).not.toHaveBeenCalled();
  });
});
