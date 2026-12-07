import { geminiApiKey, geminiTextBase } from "../costs/gemini-free-tier";

// Fixed endpoints and model IDs prevent a free fallback from silently becoming
// a paid model or forwarding a provider key to a user-supplied URL.
export const freeModels = [
  {
    id: "gemini-flash-lite",
    name: "Gemini 3.5 Flash-Lite",
    provider: "gemini",
    model: "gemini-3.5-flash-lite",
    base: geminiTextBase,
    keyName: "GEMINI_API_KEY",
    keyUrl: "https://aistudio.google.com/api-keys",
  },
  {
    id: "groq-qwen",
    name: "Qwen 3.8 27B",
    provider: "groq",
    model: "qwen/qwen3.8-27b",
    base: "https://api.groq.com/openai/v1",
    keyName: "GROQ_API_KEY",
    keyUrl: "https://console.groq.com/keys",
  },
  {
    id: "groq-gpt-oss",
    name: "GPT-OSS 120B",
    provider: "groq",
    model: "openai/gpt-oss-120b",
    base: "https://api.groq.com/openai/v1",
    keyName: "GROQ_API_KEY",
    keyUrl: "https://console.groq.com/keys",
  },
  {
    id: "openrouter-gemma",
    name: "Gemma 4 31B",
    provider: "openrouter",
    model: "google/gemma-4-31b-it:free",
    base: "https://openrouter.ai/api/v1",
    keyName: "OPENROUTER_API_KEY",
    keyUrl: "https://openrouter.ai/settings/keys",
  },
  // Stronger writer for Reel Factory scripts; last so the app's default fallback order is unchanged.
  {
    id: "gemini-flash",
    name: "Gemini 3.8 Flash",
    provider: "gemini",
    model: "gemini-3.8-flash",
    base: geminiTextBase,
    keyName: "GEMINI_API_KEY",
    keyUrl: "https://aistudio.google.com/api-keys",
  },
] as const;
export type FreeModel = (typeof freeModels)[number];
export function freeLlmEnabled() {
  return process.env.FREE_LLM_MODE === "1";
}
export function modelKey(
  model: Pick<FreeModel, "provider"> & { keyName: string },
) {
  return model.provider === "gemini"
    ? geminiApiKey()
    : process.env[model.keyName];
}
export function selectedFreeModels(): FreeModel[] {
  const ids = process.env.FREE_TEXT_MODELS?.trim()
    ? process.env.FREE_TEXT_MODELS.split(",").map((s) => s.trim())
    : freeModels.map((m) => m.id);
  if (ids.length > freeModels.length || new Set(ids).size !== ids.length)
    throw new Error(
      "FREE_TEXT_MODELS must contain unique supported model IDs.",
    );
  return ids.map((id) => {
    const model = freeModels.find((m) => m.id === id);
    if (!model)
      throw new Error(
        "FREE_TEXT_MODELS contains an unsupported model. Paid models are disabled.",
      );
    return model;
  });
}
export function assertFreeTextModel(id: string) {
  if (!freeLlmEnabled() || !freeModels.some((m) => m.id === id))
    throw new Error(
      "Enable FREE_LLM_MODE and choose a supported free text model.",
    );
}
export function freeModelStatus() {
  let selected: FreeModel[] = [];
  let error: string | undefined;
  try {
    selected = selectedFreeModels();
  } catch (e) {
    error = (e as Error).message;
  }
  return {
    enabled: freeLlmEnabled(),
    error,
    models: freeModels.map(
      ({ id, name, provider, model, keyName, keyUrl }) => ({
        id,
        name,
        provider,
        model,
        keyName,
        keyUrl,
        selected: selected.some((m) => m.id === id),
        keyPresent: Boolean(modelKey(freeModels.find((m) => m.id === id)!)),
      }),
    ),
  };
}
