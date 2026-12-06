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
import { z } from "zod";
import { connect, migrate, type Database } from "../lib/db";
import { freeModels, freeModelStatus } from "../lib/content/free-models";
import { generateFreeJson } from "../lib/content/free-text";
import { providerResetAt } from "../lib/content/free-text";
import { FreeProviderWait } from "../lib/content/free-provider-wait";
import { generateIdea, mockConcepts } from "../lib/content/generate";
import { parseAutomaticConceptPack } from "../lib/content/concepts";
import { saveBrand } from "../lib/content/brand";
import { critiqueConcept } from "../lib/content/critic";
import { reserveFreeText } from "../lib/costs/ledger";

let db: Database;
const parse = (data: unknown) =>
  z.object({ answer: z.string().min(1) }).parse(data);
const request = (subject = "test") => ({
  subject,
  dedupe: `write:${subject}`,
  messages: [{ role: "user" as const, content: "Return JSON with an answer." }],
  maxTokens: 8000,
  parse,
});
const completion = (value: unknown) =>
  Response.json({
    choices: [
      { finish_reason: "stop", message: { content: JSON.stringify(value) } },
    ],
  });
const catalog = (price = "0") =>
  Response.json({
    data: [
      {
        id: "google/gemma-4-31b-it:free",
        pricing: { prompt: price, completion: price },
        supported_parameters: ["response_format"],
      },
    ],
  });
describe("four free text models", () => {
  beforeAll(async () => {
    db = await connect("pglite:");
    await migrate(db);
  });
  beforeEach(async () => {
    vi.stubEnv("FREE_LLM_MODE", "1");
    vi.stubEnv("FREE_TEXT_MODELS", "");
    vi.stubEnv("GEMINI_API_KEY", "private-google-test-key");
    vi.stubEnv("GOOGLE_GENERATIVE_AI_API_KEY", "");
    vi.stubEnv("GROQ_API_KEY", "private-groq-test-key");
    vi.stubEnv("OPENROUTER_API_KEY", "private-router-test-key");
    vi.stubEnv("PROVIDER_MODE", "live");
    vi.stubEnv("SESSION_SECRET", "four-model-tests-secret-at-least-32-chars");
    vi.stubEnv(
      "TOKEN_ENCRYPTION_KEY",
      "four-model-tests-secret-at-least-32-chars",
    );
    vi.stubEnv("OWNER_PASSWORD", "testing-password");
    await db.exec(
      "TRUNCATE ideas,settings,cost_subjects,cost_events,audit_logs CASCADE; UPDATE budgets SET daily_limit_cents=0,monthly_limit_cents=0,post_limit_cents=0,daily_used_cents=0,monthly_used_cents=0,day=current_date,month=to_char(current_date,'YYYY-MM')",
    );
  });
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });
  afterAll(async () => {
    await db.close();
  });

  it.each(freeModels)(
    "calls $name with its fixed endpoint and validates JSON at zero budget",
    async (model) => {
      vi.stubEnv("FREE_TEXT_MODELS", model.id);
      const remote = vi.fn(async (url: string) =>
        url.endsWith("/models")
          ? catalog()
          : completion({ answer: "A useful explanation" }),
      );
      vi.stubGlobal("fetch", remote);
      const result = await generateFreeJson(db, request());
      expect(result).toMatchObject({
        provider: model.provider,
        model: model.model,
        value: { answer: "A useful explanation" },
      });
      const calls = remote.mock.calls as unknown as [string, RequestInit][];
      const post = calls.find(([url]) => url.endsWith("/chat/completions"))!;
      expect(post[0]).toBe(`${model.base}/chat/completions`);
      expect(post[1].redirect).toBe("error");
      const body = JSON.parse(post[1].body as string);
      expect(body.model).toBe(model.model);
      expect(body.response_format).toEqual({ type: "json_object" });
      if (model.provider === "groq") {
        expect(body.max_tokens).toBe(4096);
        expect(body.reasoning_effort).toBe(
          model.id === "groq-qwen" ? "none" : "low",
        );
      }
      if (model.provider === "openrouter")
        expect(body.provider).toMatchObject({
          allow_fallbacks: false,
          max_price: { prompt: 0, completion: 0 },
          require_parameters: true,
        });
      expect(
        await db.query(
          "SELECT status,reserved_cents,actual_cents FROM cost_events",
        ),
      ).toEqual([{ status: "settled", reserved_cents: 0, actual_cents: 0 }]);
    },
  );
  it("sends bounded image inputs only to a vision-capable free route", async () => {
    vi.stubEnv("FREE_TEXT_MODELS", "groq-gpt-oss,groq-qwen,gemini-flash-lite");
    const remote = vi.fn(async () => completion({ answer: "Image checked" }));
    vi.stubGlobal("fetch", remote);
    const result = await generateFreeJson(db, {
      ...request("vision"),
      images: ["data:image/jpeg;base64,/9j/"],
    });
    expect(result.provider).toBe("groq");
    expect(remote).toHaveBeenCalledTimes(1);
    const [url, options] = remote.mock.calls[0] as unknown as [
      string,
      RequestInit,
    ];
    expect(url).toContain("api.groq.com");
    expect(
      JSON.parse(String(options.body)).messages.at(-1).content[1].image_url.url,
    ).toBe("data:image/jpeg;base64,/9j/");
  });
  it("keeps image requests over Groq's three-image limit on a compatible route", async () => {
    vi.stubEnv("FREE_TEXT_MODELS", "groq-qwen,gemini-flash-lite");
    const remote = vi.fn(async () =>
      completion({ answer: "Four images checked" }),
    );
    vi.stubGlobal("fetch", remote);
    const result = await generateFreeJson(db, {
      ...request("four-images"),
      images: Array(4).fill("data:image/jpeg;base64,/9j/"),
    });
    expect(result.provider).toBe("gemini");
    expect(remote).toHaveBeenCalledTimes(1);
  });
  it("uses an explicitly free Gemini vision fallback when Flash-Lite is unavailable", async () => {
    vi.stubEnv("FREE_TEXT_MODELS", "gemini-flash-lite");
    vi.stubEnv("GEMINI_FREE_TIER_ONLY", "1");
    const remote = vi
      .fn()
      .mockResolvedValueOnce(new Response("Unavailable", { status: 503 }))
      .mockResolvedValueOnce(completion({ answer: "Photograph checked" }));
    vi.stubGlobal("fetch", remote);
    const result = await generateFreeJson(db, {
      ...request("vision-fallback"),
      images: ["data:image/jpeg;base64,/9j/"],
    });
    expect(result.model).toBe("gemini-3.8-flash");
    expect(remote).toHaveBeenCalledTimes(2);
    expect(JSON.parse(String(remote.mock.calls[1][1].body)).model).toBe(
      "gemini-3.8-flash",
    );
    expect(
      (
        await db.query<{ reserved_cents: number }>(
          "SELECT reserved_cents FROM cost_events",
        )
      ).every((c) => c.reserved_cents === 0),
    ).toBe(true);
  });
  it("uses one compact concept with consistent shot instructions for automatic generation", async () => {
    vi.stubEnv("FREE_TEXT_MODELS", "groq-qwen");
    await saveBrand(db, {
      niche: "LOCAL FIXTURE",
      audience: "Isolated automatic generation test",
      language: "English",
      timezone: "UTC",
      pillars: ["Fixtures"],
    });
    const sources = [
      {
        title: "LOCAL FIXTURE source",
        url: "https://example.com/automatic-fixture",
        excerpt: "A source used only in an isolated test.",
        retrievedAt: new Date().toISOString(),
        fixture: true,
      },
    ];
    const concept = mockConcepts("A compact fixture", sources)[0];
    concept.hook = "One concrete idea explained in a simple example";
    concept.payoff = "A concise useful takeaway for an isolated fixture.";
    concept.caption = "LOCAL FIXTURE · compact automatic concept";
    concept.subtitleSegments = [
      {
        spoken: "This fixture explains one simple practical idea.",
        caption: "This fixture explains one simple practical idea.",
      },
      {
        spoken: "A clear example makes the explanation useful.",
        caption: "A clear example makes the explanation useful.",
      },
      {
        spoken: "Keep the important limitations visible throughout it.",
        caption: "Keep the important limitations visible throughout it.",
      },
      {
        spoken: "Finish with one useful answer the viewer can remember.",
        caption: "Finish with one useful answer the viewer can remember.",
      },
    ];
    concept.narration = concept.subtitleSegments.map((s) => s.spoken).join(" ");
    const remote = vi.fn(async () => completion({ concepts: [concept] }));
    vi.stubGlobal("fetch", remote);
    const id = await generateIdea(
      db,
      "A compact automatic fixture",
      "reel",
      sources,
      undefined,
      true,
    );
    const [idea] = await db.query<{ concepts: unknown[] }>(
      "SELECT concepts FROM ideas WHERE id=$1",
      [id],
    );
    expect(idea.concepts).toHaveLength(1);
    const options = (
      remote.mock.calls[0] as unknown as [string, RequestInit]
    )[1];
    const body = JSON.parse(String(options.body));
    expect(body.max_tokens).toBe(2800);
    expect(body.messages[0].content).toContain("4–6 subtitleSegments");
    expect(body.messages[0].content.length).toBeLessThan(7500);
    expect(body.messages[0].content).not.toContain("exactly THREE");
    expect(body.messages[0].content).toContain("exactly ONE");
  });
  it("derives optional editorial metadata without manufacturing narration or source citations", () => {
    const sources = [
      {
        title: "Fixture",
        url: "https://example.com/fixture",
        excerpt: "LOCAL FIXTURE",
        retrievedAt: new Date().toISOString(),
        fixture: true,
      },
    ];
    const raw: Record<string, unknown> = {
      ...mockConcepts("A test fixture", sources)[0],
      hook: "A hook that is much longer than the photographic title limit and should use the existing short slide title instead.",
      slides: [
        {
          title: "A short photographic title",
          body: "A factual takeaway already supplied by the generated concept.",
        },
      ],
    };
    delete raw.payoff;
    delete raw.visualDirection;
    delete raw.hypothesis;
    const c = parseAutomaticConceptPack({ concepts: [raw] }).concepts[0];
    expect(c.hook).toBe("A short photographic title");
    expect(c.payoff).toBe(
      "A factual takeaway already supplied by the generated concept.",
    );
    expect(() =>
      parseAutomaticConceptPack({
        concepts: [{ ...raw, narration: undefined }],
      }),
    ).toThrow();
    expect(() =>
      parseAutomaticConceptPack({
        concepts: [{ ...raw, sourceUrls: undefined }],
      }),
    ).toThrow();
  });

  it("reaches the fourth model after three unavailable models without a paid request", async () => {
    let attempts = 0;
    const remote = vi.fn(async (url: string) =>
      url.endsWith("/models")
        ? catalog()
        : ++attempts < 4
          ? new Response("private provider body", { status: 503 })
          : completion({ answer: "Fourth model" }),
    );
    vi.stubGlobal("fetch", remote);
    expect((await generateFreeJson(db, request())).model).toBe(
      "google/gemma-4-31b-it:free",
    );
    expect(attempts).toBe(4);
    expect(
      await db.query(
        "SELECT id FROM cost_events WHERE status<>'settled' OR actual_cents<>0",
      ),
    ).toHaveLength(0);
    expect(await db.query("SELECT id FROM cost_events")).toHaveLength(4);
    const audit = JSON.stringify(
      await db.query("SELECT detail FROM audit_logs"),
    );
    expect(audit).not.toContain("private provider body");
    expect(audit).not.toContain("private-google-test-key");
  });

  it("corrects schema-invalid output once without leaking returned values", async () => {
    vi.stubEnv("FREE_TEXT_MODELS", "gemini-flash-lite");
    const remote = vi
      .fn()
      .mockResolvedValueOnce(
        completion({ answer: 42, secret: "private-model-content" }),
      )
      .mockResolvedValueOnce(completion({ answer: "A clear explanation" }));
    vi.stubGlobal("fetch", remote);
    expect((await generateFreeJson(db, request())).value.answer).toBe(
      "A clear explanation",
    );
    const body = JSON.parse(remote.mock.calls[1][1].body as string);
    expect(body.messages.at(-1).content).toContain("answer: invalid_type");
    expect(body.messages.at(-1).content).not.toContain("private-model-content");
    const ledger = await db.query<{ dedupe_key: string }>(
      "SELECT dedupe_key FROM cost_events ORDER BY id",
    );
    expect(ledger).toHaveLength(2);
    expect(new Set(ledger.map((row) => row.dedupe_key)).size).toBe(2);
    expect(
      JSON.stringify(await db.query("SELECT detail FROM audit_logs")),
    ).not.toContain("private-model-content");
  });

  it("bounds corrections and distinguishes truncation from key rejection", async () => {
    vi.stubEnv("FREE_TEXT_MODELS", "groq-gpt-oss,gemini-flash-lite");
    const truncated = () =>
      Response.json({
        choices: [
          { finish_reason: "length", message: { content: '{"answer":' } },
        ],
      });
    const remote = vi
      .fn()
      .mockResolvedValueOnce(truncated())
      .mockResolvedValueOnce(truncated())
      .mockResolvedValueOnce(
        new Response("sensitive rejection body", { status: 401 }),
      );
    vi.stubGlobal("fetch", remote);
    await expect(generateFreeJson(db, request())).rejects.toThrow(
      /GPT-OSS 120B: response cut off.*Gemini 3.5 Flash-Lite: key or account access rejected/,
    );
    expect(remote).toHaveBeenCalledTimes(3);
    expect(
      JSON.parse(remote.mock.calls[1][1].body as string).messages.at(-1)
        .content,
    ).toContain("cut off");
    expect(
      await db.query("SELECT id FROM cost_events WHERE status<>'settled'"),
    ).toHaveLength(0);
  });

  it("persists a Groq quota cooldown and skips its second model", async () => {
    vi.stubEnv("FREE_TEXT_MODELS", "groq-qwen,groq-gpt-oss,openrouter-gemma");
    const remote = vi.fn(async (url: string) =>
      url.includes("groq.com")
        ? new Response("quota", {
            status: 429,
            headers: { "retry-after": "120" },
          })
        : url.endsWith("/models")
          ? catalog()
          : completion({ answer: "Free fallback" }),
    );
    vi.stubGlobal("fetch", remote);
    await generateFreeJson(db, request());
    expect(
      remote.mock.calls.filter(([url]) => url.includes("groq.com")),
    ).toHaveLength(1);
    vi.stubEnv("FREE_TEXT_MODELS", "groq-qwen,groq-gpt-oss");
    await expect(generateFreeJson(db, request("next"))).rejects.toThrow(
      /temporarily busy/,
    );
    expect(
      remote.mock.calls.filter(([url]) => url.includes("groq.com")),
    ).toHaveLength(1);
    await db.query(
      "UPDATE settings SET value='{\"until\":0}'::jsonb WHERE key='free_llm_cooldown:groq'",
    );
    remote.mockImplementation(async () =>
      completion({ answer: "Quota reset" }),
    );
    expect((await generateFreeJson(db, request("reset"))).value.answer).toBe(
      "Quota reset",
    );
  });

  it("fails closed if OpenRouter pricing changes or the catalog is unavailable", async () => {
    vi.stubEnv("FREE_TEXT_MODELS", "openrouter-gemma");
    const remote = vi
      .fn()
      .mockResolvedValueOnce(catalog("0.01"))
      .mockRejectedValueOnce(new Error("network"));
    vi.stubGlobal("fetch", remote);
    await expect(generateFreeJson(db, request())).rejects.toThrow(
      /No configured free model/,
    );
    await expect(generateFreeJson(db, request("other"))).rejects.toThrow(
      /No configured free model/,
    );
    expect(
      remote.mock.calls.every(
        ([url]) => url === "https://openrouter.ai/api/v1/models",
      ),
    ).toBe(true);
    expect(await db.query("SELECT id FROM cost_events")).toHaveLength(0);
  });

  it("rejects invalid configuration and supports X Handler's Google variable without exposing it", async () => {
    const remote = vi.fn();
    vi.stubGlobal("fetch", remote);
    vi.stubEnv("FREE_TEXT_MODELS", "openai/paid-model");
    await expect(generateFreeJson(db, request())).rejects.toThrow(
      /unsupported model/,
    );
    expect(freeModelStatus().error).toBeTruthy();
    vi.stubEnv("FREE_TEXT_MODELS", "gemini-flash-lite");
    vi.stubEnv("GEMINI_API_KEY", "");
    vi.stubEnv("GOOGLE_GENERATIVE_AI_API_KEY", "x-handler-alias-secret");
    expect(freeModelStatus().models[0].keyPresent).toBe(true);
    expect(JSON.stringify(freeModelStatus())).not.toContain(
      "x-handler-alias-secret",
    );
    vi.stubEnv("GOOGLE_GENERATIVE_AI_API_KEY", "");
    await expect(generateFreeJson(db, request())).rejects.toThrow(
      /No model key/,
    );
    expect(remote).not.toHaveBeenCalled();
  });

  it("reuses a validated result without another provider request or reservation", async () => {
    const remote = vi
      .fn()
      .mockResolvedValue(completion({ answer: "First result" }));
    vi.stubGlobal("fetch", remote);
    await generateFreeJson(db, request());
    expect((await generateFreeJson(db, request())).value.answer).toBe(
      "First result",
    );
    expect(remote).toHaveBeenCalledTimes(1);
    expect(await db.query("SELECT id FROM cost_events")).toHaveLength(1);
  });
  it("waits before a correction would exceed the provider's remaining tokens", async () => {
    vi.stubEnv("FREE_TEXT_MODELS", "groq-qwen");
    const remote = vi.fn(
      async () =>
        new Response(
          JSON.stringify({
            choices: [
              { finish_reason: "stop", message: { content: '{"answer":42}' } },
            ],
          }),
          {
            headers: {
              "Content-Type": "application/json",
              "x-ratelimit-remaining-tokens": "10",
              "x-ratelimit-reset-tokens": "1m2s",
            },
          },
        ),
    );
    vi.stubGlobal("fetch", remote);
    const failure = await generateFreeJson(db, request("capacity")).catch(
      (error) => error,
    );
    expect(failure).toBeInstanceOf(FreeProviderWait);
    expect(failure.retryAt.getTime()).toBeGreaterThan(Date.now() + 59000);
    expect(remote).toHaveBeenCalledTimes(1);
    await expect(
      generateFreeJson(db, request("another")),
    ).rejects.toBeInstanceOf(FreeProviderWait);
    expect(remote).toHaveBeenCalledTimes(1);
    await db.query(
      "UPDATE settings SET value='{\"remaining\":8000,\"resetAt\":0}'::jsonb WHERE key='free_llm_capacity:groq'",
    );
    remote.mockImplementation(async () =>
      completion({ answer: "Corrected after waiting" }),
    );
    expect((await generateFreeJson(db, request("capacity"))).value.answer).toBe(
      "Corrected after waiting",
    );
    const retry = remote.mock.calls[1] as unknown as [string, RequestInit];
    expect(JSON.parse(String(retry[1].body)).messages.at(-1).content).toContain(
      "answer: invalid_type",
    );
    expect(remote).toHaveBeenCalledTimes(2);
  });
  it("never replays an unresolved reservation when there is no validated cached result", async () => {
    vi.stubEnv("FREE_TEXT_MODELS", "gemini-flash-lite");
    await reserveFreeText(
      db,
      "test",
      "write:test:gemini-flash-lite",
      "gemini-flash-lite",
    );
    const remote = vi.fn();
    vi.stubGlobal("fetch", remote);
    await expect(generateFreeJson(db, request())).rejects.toThrow(/Reconcile/);
    expect(remote).not.toHaveBeenCalled();
  });
  it("circuit-breaks a temporary outage and records actual attempted calls", async () => {
    vi.stubEnv("FREE_TEXT_MODELS", "gemini-flash-lite");
    const remote = vi.fn(
      async () => new Response("unavailable", { status: 503 }),
    );
    vi.stubGlobal("fetch", remote);
    await expect(
      generateFreeJson(db, request("outage")),
    ).rejects.toBeInstanceOf(FreeProviderWait);
    await expect(
      generateFreeJson(db, request("outage-next")),
    ).rejects.toBeInstanceOf(FreeProviderWait);
    expect(remote).toHaveBeenCalledTimes(1);
    expect(
      await db.query(
        "SELECT id FROM audit_logs WHERE action='free_text_request'",
      ),
    ).toHaveLength(1);
    expect(providerResetAt("2m3.5s", 0)).toBe(123500);
    expect(providerResetAt("invalid", 0)).toBeNull();
    await db.query(
      "UPDATE settings SET value='{\"until\":0}'::jsonb WHERE key='free_llm_unavailable:gemini-flash-lite'",
    );
    remote.mockImplementation(async () =>
      completion({ answer: "Capacity recovered" }),
    );
    expect((await generateFreeJson(db, request("outage"))).value.answer).toBe(
      "Capacity recovered",
    );
    expect(remote).toHaveBeenCalledTimes(2);
    expect(await db.query("SELECT id FROM cost_events")).toHaveLength(2);
  });

  it("uses the router for concept generation and critic checks, preserving validation and provenance", async () => {
    const source = {
      title: "Evidence",
      url: "https://example.com/evidence",
      excerpt: "An original example supports an explanation.",
      retrievedAt: new Date().toISOString(),
      fixture: false,
    };
    const concepts = mockConcepts("A useful example", [source]);
    await saveBrand(db, {
      niche: "Learning",
      audience: "Curious learners",
      language: "English",
      timezone: "UTC",
      pillars: ["Science"],
    });
    vi.stubEnv("FREE_TEXT_MODELS", "groq-qwen,groq-gpt-oss");
    const bad = structuredClone(concepts);
    bad[0].sourceUrls = ["https://invented.example"];
    const remote = vi
      .fn()
      .mockResolvedValueOnce(completion({ concepts: bad }))
      .mockResolvedValueOnce(completion({ concepts: bad }))
      .mockResolvedValueOnce(completion({ concepts }))
      .mockResolvedValueOnce(
        completion({
          passed: false,
          issues: ["Needs source review"],
          evidence: [],
        }),
      );
    vi.stubGlobal("fetch", remote);
    const id = await generateIdea(db, "A useful example", "image", [source]);
    const [idea] = await db.query<{
      mock: boolean;
      brief: { generation: { model: string } };
    }>("SELECT mock,brief FROM ideas WHERE id=$1", [id]);
    expect(idea.mock).toBe(false);
    const prompt = JSON.parse(remote.mock.calls[0][1].body as string)
      .messages[0].content;
    expect(prompt).toContain("Explain one idea for a beginner");
    expect(prompt).toContain("exactly THREE distinct concepts");
    expect(prompt).toContain(
      "Hindi spoken/narration fields must use Devanagari",
    );
    expect(idea.brief.generation.model).toBe("openai/gpt-oss-120b");
    expect((await critiqueConcept(db, id, concepts[0], [source])).passed).toBe(
      false,
    );
    expect(remote).toHaveBeenCalledTimes(4);
  });
});
