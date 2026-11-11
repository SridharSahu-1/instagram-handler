import type { Database } from "../db";
import { reserveFreeText, settle } from "../costs/ledger";
import {
  freeLlmEnabled,
  modelKey,
  selectedFreeModels,
  type FreeModel,
} from "./free-models";

export type JsonRequest<T> = {
  subject: string;
  dedupe: string;
  messages: { role: "system" | "user"; content: string }[];
  maxTokens: number;
  parse: (data: unknown) => T;
};
type Failure =
  "quota" | "access" | "unavailable" | "invalid_output" | "catalog";
const cooldownKey = (provider: string) => `free_llm_cooldown:${provider}`;

async function coolingDown(db: Database, provider: string) {
  const [row] = await db.query<{ value: { until?: number } }>(
    "SELECT value FROM settings WHERE key=$1",
    [cooldownKey(provider)],
  );
  return typeof row?.value?.until === "number" && row.value.until > Date.now();
}
async function coolDown(db: Database, provider: string, retry: string | null) {
  const seconds = retry === null ? NaN : Number(retry);
  const delay = Number.isFinite(seconds)
    ? seconds * 1000
    : retry
      ? Date.parse(retry) - Date.now()
      : 60000;
  const until =
    Date.now() +
    Math.max(60000, Math.min(Number.isFinite(delay) ? delay : 60000, 86400000));
  await db.query(
    "INSERT INTO settings(key,value) VALUES($1,$2::jsonb) ON CONFLICT(key) DO UPDATE SET value=excluded.value,updated_at=now()",
    [cooldownKey(provider), JSON.stringify({ until })],
  );
}

async function checkOpenRouter(model: FreeModel) {
  // Check current public catalog rather than trusting an old ':free' label.
  const response = await fetch("https://openrouter.ai/api/v1/models", {
    redirect: "error",
    signal: AbortSignal.timeout(5000),
  });
  if (!response.ok) return false;
  const body = (await response.json()) as {
    data?: {
      id: string;
      pricing?: { prompt?: string; completion?: string };
      supported_parameters?: string[];
    }[];
  };
  const entry = body.data?.find((m) => m.id === model.model);
  return (
    entry?.pricing?.prompt === "0" &&
    entry.pricing.completion === "0" &&
    entry.supported_parameters?.includes("response_format")
  );
}

export async function generateFreeJson<T>(
  db: Database,
  request: JsonRequest<T>,
) {
  if (!freeLlmEnabled())
    throw new Error("Enable FREE_LLM_MODE before using the free text router.");
  const models = selectedFreeModels().filter((m) => modelKey(m));
  if (!models.length)
    throw new Error(
      "Add GEMINI_API_KEY (or GOOGLE_GENERATIVE_AI_API_KEY), GROQ_API_KEY or OPENROUTER_API_KEY privately in Vercel, then redeploy. No model key is configured.",
    );
  const failures: { model: string; reason: Failure }[] = [];
  const deadline = Date.now() + 90000;
  for (const model of models) {
    if (Date.now() >= deadline) break;
    // Groq models share an organization quota. A provider-wide cooldown avoids
    // immediately hammering the second model after a 429 from the first.
    if (await coolingDown(db, model.provider)) {
      failures.push({ model: model.id, reason: "quota" });
      continue;
    }
    if (model.provider === "openrouter") {
      let allowed = false;
      try {
        allowed = Boolean(await checkOpenRouter(model));
      } catch {
        /* Fail closed when pricing cannot be established. */
      }
      if (!allowed) {
        failures.push({ model: model.id, reason: "catalog" });
        await db.query(
          "INSERT INTO audit_logs(action,detail) VALUES('free_text_failure',$1::jsonb)",
          [
            JSON.stringify({
              subject: request.subject,
              model: model.id,
              reason: "catalog",
            }),
          ],
        );
        continue;
      }
    }
    // Reservation/DB failures must stop the request, not trigger another model.
    const charge = await reserveFreeText(
      db,
      request.subject,
      `${request.dedupe}:${model.id}`,
      model.id,
    );
    let reason: Failure = "unavailable";
    let status: number | undefined;
    let retryAfter: string | null = null;
    let value: T;
    try {
      const response = await fetch(`${model.base}/chat/completions`, {
        method: "POST",
        redirect: "error",
        headers: {
          Authorization: `Bearer ${modelKey(model)}`,
          "Content-Type": "application/json",
        },
        signal: AbortSignal.timeout(
          Math.max(1, Math.min(30000, deadline - Date.now())),
        ),
        body: JSON.stringify({
          model: model.model,
          max_tokens:
            model.provider === "groq"
              ? Math.min(request.maxTokens, 4096)
              : request.maxTokens,
          response_format: { type: "json_object" },
          messages: request.messages,
          ...(model.provider === "gemini"
            ? { reasoning_effort: "minimal" }
            : {}),
          ...(model.provider === "openrouter"
            ? {
                provider: {
                  require_parameters: true,
                  allow_fallbacks: false,
                  max_price: { prompt: 0, completion: 0 },
                },
              }
            : {}),
        }),
      });
      status = response.status;
      if (!response.ok) {
        reason =
          status === 429
            ? "quota"
            : [401, 402, 403].includes(status)
              ? "access"
              : "unavailable";
        retryAfter = response.headers.get("retry-after");
        throw new Error();
      }
      reason = "invalid_output";
      const body = (await response.json()) as {
        choices?: { finish_reason?: string; message?: { content?: string } }[];
      };
      const choice = body.choices?.[0];
      if (
        !choice?.message?.content ||
        (choice.finish_reason && choice.finish_reason !== "stop")
      )
        throw new Error();
      value = request.parse(JSON.parse(choice.message.content));
    } catch {
      await settle(db, charge, 0);
      if (status === 429) await coolDown(db, model.provider, retryAfter);
      failures.push({ model: model.id, reason });
      // Do not persist provider bodies, source text, keys, or raw exceptions.
      await db.query(
        "INSERT INTO audit_logs(action,detail) VALUES('free_text_failure',$1::jsonb)",
        [
          JSON.stringify({
            subject: request.subject,
            model: model.id,
            reason,
            status,
          }),
        ],
      );
      continue;
    }
    await settle(db, charge, 0);
    await db.query(
      "INSERT INTO audit_logs(action,detail) VALUES('free_text_result',$1::jsonb)",
      [
        JSON.stringify({
          subject: request.subject,
          model: model.id,
          provider: model.provider,
          status: "validated",
        }),
      ],
    );
    return { value, provider: model.provider, model: model.model, free: true };
  }
  const quotaOnly =
    failures.length > 0 && failures.every((f) => f.reason === "quota");
  throw new Error(
    quotaOnly
      ? "Configured free models are rate limited or their quota is exhausted. Wait for the provider reset; no paid fallback was used."
      : "No configured free model returned valid output. Check model access, keys and quotas in Settings. No paid fallback was used.",
  );
}
