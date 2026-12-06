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
import { getBrand, saveBrand, type Brand } from "../lib/content/brand";
import { generateIdea, mockConcepts, type Idea } from "../lib/content/generate";
import {
  narrationInstructions,
  speechStyle,
  validateNarrationLanguage,
  captionPlan,
  reelTextSegments,
  validateCaption,
  textStyle,
} from "../lib/content/language";
import { geminiMedia } from "../lib/media/gemini";
import { captionAss, fixtureWav } from "../lib/media/video";
import { newsTrends } from "../lib/research/public-trends";
import { requestProduction } from "../lib/media/production";
import { produceReel } from "../lib/media/reels";
import { getAsset } from "../lib/media/store";

let db: Database, profile: Brand;
const source = {
  title: "Science example",
  url: "https://example.com/science",
  excerpt: "Fixture research only",
  fixture: true,
  retrievedAt: new Date().toISOString(),
};

describe("Hindi learning channel", () => {
  beforeAll(async () => {
    db = await connect("pglite:");
    await migrate(db);
    profile = (await getBrand(db))!;
  });
  beforeEach(async () => {
    await saveBrand(db, profile);
    vi.stubEnv("PROVIDER_MODE", "mock");
    vi.stubEnv("SESSION_SECRET", "s".repeat(40));
    vi.stubEnv("TOKEN_ENCRYPTION_KEY", "k".repeat(40));
    vi.stubEnv("OWNER_PASSWORD", "testing-password");
    await db.exec(
      "TRUNCATE ideas,cost_subjects,cost_events CASCADE; UPDATE budgets SET daily_limit_cents=100,monthly_limit_cents=100,post_limit_cents=100,daily_used_cents=0,monthly_used_cents=0,day=current_date,month=to_char(current_date,'YYYY-MM')",
    );
  });
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });
  afterAll(async () => {
    await db.close();
  });

  it("installs the requested channel profile once and preserves later owner edits", async () => {
    expect(profile.language).toBe("Hindi");
    expect(profile.timezone).toBe("Asia/Kolkata");
    expect(profile.pillars).toHaveLength(5);
    expect(profile.tone).toContain("verified recent trend");
    await saveBrand(db, { ...profile, tone: "Owner edited tone" });
    await migrate(db);
    expect((await getBrand(db))?.tone).toBe("Owner edited tone");
  });

  it("makes Hindi demo narration without paid calls and rejects English scripts for Hindi Reels", async () => {
    const remote = vi.fn();
    vi.stubGlobal("fetch", remote);
    const id = await generateIdea(db, "Why the sky changes colour", "reel", [
      source,
    ]);
    const [idea] = await db.query<Idea>("SELECT * FROM ideas WHERE id=$1", [
      id,
    ]);
    expect(idea.mock).toBe(true);
    expect(idea.concepts[0].narration).toContain("यह अभ्यास");
    expect(() =>
      validateNarrationLanguage(idea.concepts, "Hindi"),
    ).not.toThrow();
    expect(() =>
      validateNarrationLanguage(
        mockConcepts("Science example", [source]),
        "Hindi",
      ),
    ).toThrow("Hindi narration");
    expect(narrationInstructions("Hindi")).toContain("Devanagari");
    expect(remote).not.toHaveBeenCalled();
  });

  it("keeps Hindi transcript separate from speech direction in the provider request", async () => {
    vi.stubEnv("GEMINI_API_KEY", "test-key");
    vi.stubEnv("TTS_MODEL", "test-tts");
    vi.stubEnv("TTS_MAX_CALL_CENTS", "1");
    const remote = vi.fn().mockResolvedValue(
      Response.json({
        id: "audio-1",
        status: "completed",
        steps: [
          {
            content: [
              {
                type: "audio",
                mime_type: "audio/wav",
                data: fixtureWav(1).toString("base64"),
              },
            ],
          },
        ],
      }),
    );
    vi.stubGlobal("fetch", remote);
    const transcript = "आज हम एक मज़ेदार उदाहरण से विज्ञान की बात समझेंगे।";
    const result = await geminiMedia(db, {
      subject: "hindi-audio",
      key: "hindi-audio",
      type: "audio",
      prompt: transcript,
      speechStyle: speechStyle(profile),
    });
    const body = JSON.parse(remote.mock.calls[0][1].body);
    const part = body.input[0].content[0];
    expect(part.text).toBe(transcript);
    expect(part.annotations[0]).toMatchObject({ type: "speech_metadata" });
    expect(part.annotations[0].style).toContain("Hindi");
    expect(result.bytes.subarray(0, 4).toString()).toBe("RIFF");
  });

  it("finds pillar-related India news without using the full descriptive brand as an AND query", async () => {
    const remote = vi
      .fn()
      .mockResolvedValue(new Response("<rss><channel></channel></rss>"));
    vi.stubGlobal("fetch", remote);
    await newsTrends(profile, "Science and space");
    const url = new URL(remote.mock.calls[0][0]);
    expect(url.searchParams.get("gl")).toBe("IN");
    expect(url.searchParams.get("q")).toContain('"science" OR "space"');
    expect(url.searchParams.get("q")).not.toContain(profile.niche);
  });

  it("selects a Devanagari-capable caption font for Hindi subtitles", () => {
    const ass = captionAss([{ text: "सीखने का मज़ेदार तरीका", duration: 3 }]);
    expect(ass).toContain("Noto Sans Devanagari");
    expect(ass).toContain("सीखने");
  });
  it("rejects a Sun-to-sky translation mismatch before requesting speech", async () => {
    await saveBrand(db, {
      ...profile,
      captionLanguage: "English",
      subtitleLanguage: "English",
    });
    await db.query(
      "INSERT INTO accounts(id,username,mode) VALUES ('alignment-check','alignment','mock') ON CONFLICT DO NOTHING",
    );
    const id = await generateIdea(db, "Why the sky is blue", "reel", [source]);
    const [idea] = await db.query<Idea>("SELECT * FROM ideas WHERE id=$1", [
      id,
    ]);
    const pairs = [
      {
        spoken: "सूरज की रोशनी में कई रंग होते हैं।",
        caption: "The sky looks blue.",
      },
      {
        spoken: "हवा नीली रोशनी को अधिक बिखेरती है।",
        caption: "Air scatters blue light more.",
      },
      {
        spoken: "इसलिए दिन में आसमान नीला दिखता है।",
        caption: "That is why the sky looks blue.",
      },
    ];
    idea.concepts[0].narration = pairs.map((p) => p.spoken).join(" ");
    idea.concepts[0].subtitleSegments = pairs;
    await db.query(
      "UPDATE ideas SET concepts=$2::jsonb,state='concept_selected',brief=brief||'{\"chosen\":0}'::jsonb WHERE id=$1",
      [id, JSON.stringify(idea.concepts)],
    );
    await requestProduction(db, id, "alignment-check");
    vi.stubEnv("PROVIDER_MODE", "live");
    const provider = vi.fn();
    vi.stubGlobal("fetch", provider);
    await expect(
      produceReel(db, id, "alignment-check", async () => {}),
    ).rejects.toThrow(/different visual subjects/);
    expect(provider).not.toHaveBeenCalled();
  });

  it("keeps Hindi speech while producing English or Romanized Hindi captions and subtitles", async () => {
    for (const style of ["English", "Romanized Hindi"] as const) {
      const selected = {
        ...profile,
        captionLanguage: style,
        subtitleLanguage: style,
      };
      const plan = captionPlan(selected, "One useful idea");
      const concept = mockConcepts(
        "One useful idea",
        [source],
        "Hindi",
        plan,
      )[0];
      expect(() => validateNarrationLanguage([concept], "Hindi")).not.toThrow();
      expect(() => validateCaption(concept, style)).not.toThrow();
      const pairs = reelTextSegments(concept, style);
      expect(pairs.map((p) => p.spoken).join(" ")).toBe(concept.narration);
      expect(
        pairs.every((p) => !/\p{Script=Devanagari}/u.test(p.caption)),
      ).toBe(true);
      expect(
        captionAss(pairs.map((p) => ({ text: p.caption, duration: 3 }))),
      ).not.toContain("Noto Sans Devanagari");
      if (style === "Romanized Hindi")
        expect(concept.caption).toContain("Aaj kuch naya seekhte hain");
    }
    expect(profile.captionLanguage).toBe("Mixed");
    expect(profile.subtitleLanguage).toBe("Mixed");
    const choices = Array.from({ length: 100 }, (_, i) =>
      textStyle("Mixed", `topic ${i}`),
    );
    expect(choices).toContain("English");
    expect(choices).toContain("Romanized Hindi");
    expect(choices.filter((c) => c === "English").length).toBeGreaterThan(
      choices.filter((c) => c === "Romanized Hindi").length,
    );
  });

  it("rejects missing translations, stale narration pairs and Devanagari written captions", () => {
    const concept = mockConcepts("One useful idea", [source], "Hindi", {
      post: "English",
      subtitles: "English",
    })[0];
    expect(() =>
      reelTextSegments({ ...concept, subtitleSegments: undefined }, "English"),
    ).toThrow("missing");
    expect(() =>
      reelTextSegments(
        { ...concept, narration: concept.narration + " नई बात" },
        "English",
      ),
    ).toThrow("match the narration");
    expect(() =>
      validateCaption({ ...concept, caption: "आज कुछ सीखते हैं" }, "English"),
    ).toThrow("English letters");
    expect(() =>
      reelTextSegments(
        {
          ...concept,
          subtitleSegments: concept.subtitleSegments!.map((s, i) =>
            i ? s : { ...s, caption: "गलत लिपि" },
          ),
        },
        "English",
      ),
    ).toThrow("English letters");
  });

  it("renders English subtitles using measured fixture-audio timing while preserving Hindi transcripts", async () => {
    await saveBrand(db, {
      ...profile,
      captionLanguage: "English",
      subtitleLanguage: "English",
    });
    await db.query(
      "INSERT INTO accounts(id,username,mode) VALUES ('bilingual-account','bilingual','mock') ON CONFLICT DO NOTHING",
    );
    const id = await generateIdea(db, "A bilingual learning example", "reel", [
      source,
    ]);
    await db.query(
      "UPDATE ideas SET state='concept_selected',brief=brief||'{\"chosen\":0}'::jsonb WHERE id=$1",
      [id],
    );
    await requestProduction(db, id, "bilingual-account");
    await produceReel(db, id, "bilingual-account", async () => {});
    const [draft] = await db.query<{ manifest: string[] }>(
      "SELECT manifest FROM drafts WHERE idea_id=$1",
      [id],
    );
    const video = await getAsset(db, draft.manifest[0]);
    expect(video.metadata).toMatchObject({
      narrationLanguage: "Hindi",
      subtitleStyle: "English",
      fixture: true,
      audio: "fixture tone; no synthesized speech",
    });
    expect(String(video.metadata.captions)).toContain(
      "Let's make a tricky idea",
    );
    expect(String(video.metadata.captions)).not.toMatch(
      /\p{Script=Devanagari}/u,
    );
    const audio = await db.query<{
      metadata: { transcript: string; language: string };
    }>("SELECT metadata FROM assets WHERE cache_key LIKE $1", [
      `speech:${id}:%`,
    ]);
    expect(audio.length).toBeGreaterThan(1);
    expect(
      audio.every(
        (a) =>
          a.metadata.language === "Hindi" &&
          /\p{Script=Devanagari}/u.test(a.metadata.transcript),
      ),
    ).toBe(true);
  }, 180000);
});
