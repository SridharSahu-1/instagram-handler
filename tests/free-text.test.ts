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
import { generateIdea, mockConcepts } from "../lib/content/generate";
import { saveBrand } from "../lib/content/brand";
import { critiqueConcept } from "../lib/content/critic";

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
        expect(body.reasoning_effort).toBeUndefined();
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
      /quota is exhausted/,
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

  it("does not convert a duplicate reservation into another provider request", async () => {
    const remote = vi
      .fn()
      .mockResolvedValue(completion({ answer: "First result" }));
    vi.stubGlobal("fetch", remote);
    await generateFreeJson(db, request());
    await expect(generateFreeJson(db, request())).rejects.toThrow(
      /already reserved/,
    );
    expect(remote).toHaveBeenCalledTimes(1);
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
    expect(idea.brief.generation.model).toBe("openai/gpt-oss-120b");
    expect((await critiqueConcept(db, id, concepts[0], [source])).passed).toBe(
      false,
    );
    expect(remote).toHaveBeenCalledTimes(3);
  });
});
