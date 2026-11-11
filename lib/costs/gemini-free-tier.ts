// Explicit owner assertion: the key belongs to an unbilled Google AI Studio
// project. API keys do not expose billing tier, so the app cannot verify it.
export const geminiTextBase =
  "https://generativelanguage.googleapis.com/v1beta/openai";
export const defaultFreeTextModel = "gemini-3.5-flash-lite";
export const defaultFreeSpeechModel = "gemini-3.8-flash-lite-tts";
const models = {
  text: new Set([
    defaultFreeTextModel,
    "gemini-3.1-flash-lite",
    "gemini-3.6-flash",
    "gemini-3.8-flash",
  ]),
  audio: new Set([
    defaultFreeSpeechModel,
    "gemini-3.8-flash-tts",
    "gemini-3.1-flash-tts-preview",
    "gemini-2.5-flash-preview-tts",
  ]),
};
export function geminiFreeTierOnly() {
  return process.env.GEMINI_FREE_TIER_ONLY === "1";
}
export function geminiApiKey() {
  return process.env.GEMINI_API_KEY || process.env.GOOGLE_GENERATIVE_AI_API_KEY;
}
export function assertFreeGemini(
  kind: "text" | "audio",
  model: string,
  base = geminiTextBase,
) {
  if (
    !geminiFreeTierOnly() ||
    base.replace(/\/$/, "") !== geminiTextBase ||
    !models[kind].has(model)
  )
    throw new Error(
      "Free-tier mode requires the Google Gemini endpoint and an explicitly supported free-tier model. Paid fallback is disabled.",
    );
}
export function textProvider(critic = false) {
  const free = geminiFreeTierOnly();
  const base = process.env.TEXT_BASE_URL || (free ? geminiTextBase : "");
  const key = free
    ? geminiApiKey() || process.env.TEXT_API_KEY
    : process.env.TEXT_API_KEY;
  const model =
    (critic ? process.env.CRITIC_MODEL : undefined) ||
    process.env.TEXT_MODEL ||
    (free ? defaultFreeTextModel : "");
  if (!base.startsWith("https://") || !key || !model)
    throw new Error(
      free
        ? "Add GEMINI_API_KEY to the hosting environment using an unbilled Google AI Studio project, then redeploy."
        : "Configure TEXT_BASE_URL, TEXT_API_KEY and TEXT_MODEL in the hosting environment, or enable GEMINI_FREE_TIER_ONLY with GEMINI_API_KEY, then redeploy.",
    );
  if (free) assertFreeGemini("text", model, base);
  return { base, key, model, free };
}
