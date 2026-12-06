import type { Database } from "../db";
import { textProvider } from "../costs/gemini-free-tier";
import { reserve, reserveFreeGemini, settle } from "../costs/ledger";
import { freeLlmEnabled } from "./free-models";
import { generateFreeJson, type JsonRequest } from "./free-text";

export async function generateJson<T>(
  db: Database,
  request: JsonRequest<T>,
  critic = false,
) {
  if (freeLlmEnabled()) return generateFreeJson(db, request);
  if (request.images?.length)
    throw new Error(
      "Enable the free model router for automatic image checks; paid vision fallback is disabled",
    );
  const { base, key, model, free } = textProvider(critic);
  const charge = free
    ? await reserveFreeGemini(
        db,
        request.subject,
        critic ? "critic" : "text",
        request.dedupe,
        "text",
        model,
        base,
      )
    : await reserve(
        db,
        request.subject,
        critic ? "critic" : "text",
        request.dedupe,
        Number(process.env.TEXT_MAX_CALL_CENTS ?? 0),
      );
  let quota = false;
  try {
    const response = await fetch(
      `${base.replace(/\/$/, "")}/chat/completions`,
      {
        method: "POST",
        redirect: "error",
        signal: AbortSignal.timeout(60000),
        headers: {
          Authorization: `Bearer ${key}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          model,
          ...(free ? { reasoning_effort: "minimal" } : {}),
          max_tokens: request.maxTokens,
          response_format: { type: "json_object" },
          messages: request.messages,
        }),
      },
    );
    quota = response.status === 429;
    if (!response.ok) throw new Error();
    const data = await response.json();
    const value = request.parse(
      JSON.parse(data.choices?.[0]?.message?.content ?? "{}"),
    );
    await settle(db, charge, free ? 0 : null);
    return { value, provider: free ? "gemini" : "compatible", model, free };
  } catch {
    await settle(db, charge, free ? 0 : null);
    throw new Error(
      free
        ? quota
          ? "Gemini free-tier quota is exhausted or rate limited. Wait for Google's quota to reset; no paid fallback was used."
          : "Gemini free-tier generation failed or returned invalid output. Check the key, model access and Google AI Studio quota. No paid fallback was used."
        : "Concept generation failed or returned invalid output. Check pending provider costs before trying again.",
    );
  }
}
