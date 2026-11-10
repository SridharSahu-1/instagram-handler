import {
  afterAll,
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";
import { connect, migrate, type Database } from "../lib/db";
import { reserve, reserveFreeGemini } from "../lib/costs/ledger";
import {
  defaultFreeTextModel,
  geminiTextBase,
  textProvider,
} from "../lib/costs/gemini-free-tier";
import { saveBrand } from "../lib/content/brand";
import { generateIdea, mockConcepts } from "../lib/content/generate";
import { critiqueConcept } from "../lib/content/critic";
import { geminiMedia } from "../lib/media/gemini";
import { fixtureWav } from "../lib/media/video";

let db: Database;
const source = {
  title: "Source",
  url: "https://example.com/evidence",
  excerpt: "A familiar example makes an explanation clear.",
  retrievedAt: new Date().toISOString(),
  fixture: false,
};
describe("explicit unbilled Gemini mode", () => {
  beforeAll(async () => {
    db = await connect("pglite:");
    await migrate(db);
  });
  beforeEach(async () => {
    vi.stubEnv("SESSION_SECRET", "free-tier-testing-secret-with-32-characters");
    vi.stubEnv(
      "TOKEN_ENCRYPTION_KEY",
      "free-tier-testing-secret-with-32-characters",
    );
    vi.stubEnv("OWNER_PASSWORD", "testing-password");
    vi.stubEnv("PROVIDER_MODE", "live");
    vi.stubEnv("GEMINI_FREE_TIER_ONLY", "1");
    vi.stubEnv("GEMINI_API_KEY", "test-only-not-a-real-key");
    for (const key of [
      "TEXT_BASE_URL",
      "TEXT_API_KEY",
      "TEXT_MODEL",
      "CRITIC_MODEL",
      "TTS_MODEL",
    ])
      vi.stubEnv(key, "");
    await db.exec(
      "TRUNCATE ideas,settings,cost_subjects,cost_events CASCADE; UPDATE budgets SET daily_limit_cents=0,monthly_limit_cents=0,post_limit_cents=0,daily_used_cents=0,monthly_used_cents=0,day=current_date,month=to_char(current_date,'YYYY-MM')",
    );
    await saveBrand(db, {
      niche: "Learning",
      audience: "Curious learners",
      language: "English",
      timezone: "Asia/Kolkata",
      pillars: ["Science"],
    });
  });
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });
  afterAll(async () => {
    await db.close();
  });

  it("writes real concept and critic results at zero budget with a single Google key", async () => {
    const concepts = mockConcepts("One useful example", [source]);
    const remote = vi
      .fn()
      .mockResolvedValueOnce(
        Response.json({
          choices: [{ message: { content: JSON.stringify({ concepts }) } }],
        }),
      )
      .mockResolvedValueOnce(
        Response.json({
          choices: [
            {
              message: {
                content: JSON.stringify({
                  passed: false,
                  issues: ["Review this claim"],
                  evidence: [],
                }),
              },
            },
          ],
        }),
      );
    vi.stubGlobal("fetch", remote);
    const id = await generateIdea(db, "One useful example", "image", [source]);
    const [idea] = await db.query<{ mock: boolean }>(
      "SELECT mock FROM ideas WHERE id=$1",
      [id],
    );
    expect(idea.mock).toBe(false);
    expect((await critiqueConcept(db, id, concepts[0], [source])).passed).toBe(
      false,
    );
    expect(remote).toHaveBeenCalledTimes(2);
    for (const [url, request] of remote.mock.calls) {
      expect(url).toBe(`${geminiTextBase}/chat/completions`);
      expect(JSON.parse(request.body)).toMatchObject({
        model: defaultFreeTextModel,
        response_format: { type: "json_object" },
      });
    }
    expect(
      await db.query(
        "SELECT status,actual_cents,reserved_cents FROM cost_events",
      ),
    ).toEqual([
      { status: "settled", actual_cents: 0, reserved_cents: 0 },
      { status: "settled", actual_cents: 0, reserved_cents: 0 },
    ]);
    const [budget] = await db.query(
      "SELECT daily_used_cents,monthly_used_cents FROM budgets",
    );
    expect(budget).toEqual({ daily_used_cents: 0, monthly_used_cents: 0 });
  });

  it("fails once on quota exhaustion without a paid fallback or pending money", async () => {
    const remote = vi
      .fn()
      .mockResolvedValue(new Response("quota", { status: 429 }));
    vi.stubGlobal("fetch", remote);
    await expect(
      generateIdea(db, "A quota-limited idea", "image", [source]),
    ).rejects.toThrow(/free-tier quota/);
    expect(remote).toHaveBeenCalledTimes(1);
    expect(await db.query("SELECT id FROM ideas")).toHaveLength(0);
    expect(
      await db.query("SELECT status,actual_cents FROM cost_events"),
    ).toEqual([{ status: "settled", actual_cents: 0 }]);
  });

  it("rejects non-Google endpoints, paid models and unconfigured keys before HTTP", async () => {
    const remote = vi.fn();
    vi.stubGlobal("fetch", remote);
    vi.stubEnv(
      "TEXT_BASE_URL",
      "https://generativelanguage.googleapis.com.attacker.example/v1beta/openai",
    );
    await expect(
      generateIdea(db, "Unsafe endpoint", "image", [source]),
    ).rejects.toThrow(/Free-tier mode/);
    vi.stubEnv("TEXT_BASE_URL", geminiTextBase);
    vi.stubEnv("TEXT_MODEL", "gemini-3.1-pro-preview");
    expect(() => textProvider()).toThrow(/Free-tier mode/);
    vi.stubEnv("TEXT_MODEL", "");
    vi.stubEnv("GEMINI_API_KEY", "");
    expect(() => textProvider()).toThrow(/Add GEMINI_API_KEY/);
    expect(remote).not.toHaveBeenCalled();
  });

  it("preserves paid cost gates and free request deduplication", async () => {
    await expect(reserve(db, "paid", "text", "paid", 0)).rejects.toThrow(
      /positive/,
    );
    await expect(reserve(db, "paid", "text", "paid", 1)).rejects.toThrow(
      /spending limit/,
    );
    await reserveFreeGemini(
      db,
      "free",
      "text",
      "free",
      "text",
      defaultFreeTextModel,
    );
    await expect(
      reserveFreeGemini(
        db,
        "free",
        "text",
        "free",
        "text",
        defaultFreeTextModel,
      ),
    ).rejects.toThrow(/already reserved/);
    vi.stubEnv("GEMINI_FREE_TIER_ONLY", "0");
    await expect(
      reserveFreeGemini(
        db,
        "other",
        "text",
        "other",
        "text",
        defaultFreeTextModel,
      ),
    ).rejects.toThrow(/Free-tier mode/);
  });

  it("allows zero-budget speech but rejects paid image generation before HTTP", async () => {
    const remote = vi
      .fn()
      .mockResolvedValue(
        Response.json({
          id: "speech-fixture",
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
    const result = await geminiMedia(db, {
      subject: "reel",
      key: "speech",
      type: "audio",
      prompt: "यह एक उदाहरण है।",
      speechStyle: "Hindi",
    });
    expect(result.bytes.subarray(0, 4).toString()).toBe("RIFF");
    await expect(
      geminiMedia(db, {
        subject: "reel",
        key: "art",
        type: "image",
        prompt: "Artwork",
      }),
    ).rejects.toThrow(/disabled in free-tier/);
    expect(remote).toHaveBeenCalledTimes(1);
    expect(
      await db.query("SELECT status,actual_cents FROM cost_events"),
    ).toEqual([{ status: "settled", actual_cents: 0 }]);
  });
});
