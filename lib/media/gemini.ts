import type { Database } from "../db";
import { reserve, reserveFreeGemini, settle } from "../costs/ledger";
import {
  defaultFreeSpeechModel,
  geminiApiKey,
  geminiFreeTierOnly,
} from "../costs/gemini-free-tier";
export type Interaction = {
  id: string;
  status: string;
  steps?: {
    type?: string;
    content?: {
      type: string;
      data?: string;
      mime_type?: string;
      text?: string;
    }[];
  }[];
};
export function outputMedia(response: Interaction, type: "image" | "audio") {
  if (response.status !== "completed")
    throw new Error(
      "Generation did not complete; inspect the saved provider request",
    );
  const part = response.steps
    ?.flatMap((s) => s.content ?? [])
    .find((c) => c.type === type && c.data);
  if (!part?.data) throw new Error("The provider returned no generated media");
  const bytes = Buffer.from(part.data, "base64");
  if (!bytes.length || bytes.length > 100 * 1024 * 1024)
    throw new Error("Generated media exceeds size limits");
  return { bytes, mime: part.mime_type ?? "", providerId: response.id };
}
export async function geminiMedia(
  db: Database,
  input: {
    subject: string;
    key: string;
    type: "image" | "audio";
    prompt: string;
    speechStyle?: string;
  },
) {
  const free = geminiFreeTierOnly();
  if (free && input.type === "image")
    throw new Error(
      "AI image generation is disabled in free-tier mode. Use template visuals instead.",
    );
  const model =
    input.type === "image"
      ? process.env.IMAGE_MODEL
      : process.env.TTS_MODEL || (free ? defaultFreeSpeechModel : undefined);
  const key = geminiApiKey();
  if (!key || !model)
    throw new Error(`Configure Gemini ${input.type} model and API key`);
  const charge = free
    ? await reserveFreeGemini(
        db,
        input.subject,
        "gemini-audio",
        input.key,
        "audio",
        model,
      )
    : await reserve(
        db,
        input.subject,
        `gemini-${input.type}`,
        input.key,
        Number(
          input.type === "image"
            ? (process.env.IMAGE_MAX_CALL_CENTS ?? 0)
            : (process.env.TTS_MAX_CALL_CENTS ?? 0),
        ),
      );
  let quotaExceeded = false;
  try {
    const response = await fetch(
      "https://generativelanguage.googleapis.com/v1beta/interactions",
      {
        method: "POST",
        signal: AbortSignal.timeout(120000),
        headers: { "x-goog-api-key": key, "Content-Type": "application/json" },
        body: JSON.stringify({
          model,
          input:
            input.type === "audio"
              ? [
                  {
                    type: "user_input",
                    content: [
                      {
                        type: "text",
                        text: input.prompt,
                        ...(input.speechStyle
                          ? {
                              annotations: [
                                {
                                  type: "speech_metadata",
                                  style: input.speechStyle,
                                },
                              ],
                            }
                          : {}),
                      },
                    ],
                  },
                ]
              : input.prompt,
          store: true,
          response_format:
            input.type === "image"
              ? { type: "image", mime_type: "image/jpeg", aspect_ratio: "4:5" }
              : { type: "audio", mime_type: "audio/wav" },
          ...(input.type === "audio"
            ? {
                generation_config: {
                  speech_config: [{ voice: process.env.TTS_VOICE ?? "Kore" }],
                },
              }
            : {}),
        }),
      },
    );
    quotaExceeded = response.status === 429;
    if (!response.ok) throw new Error("Media provider request failed");
    const result = (await response.json()) as Interaction;
    // Save a returned provider ID even if generation status/media is incomplete.
    await db.query(
      "INSERT INTO audit_logs(action,detail) VALUES('provider_response',$1::jsonb)",
      [
        JSON.stringify({
          reservation: charge,
          providerId: result.id,
          status: result.status,
        }),
      ],
    );
    await settle(db, charge, free ? 0 : null);
    return outputMedia(result, input.type);
  } catch {
    await settle(db, charge, free ? 0 : null);
    throw new Error(
      free
        ? quotaExceeded
          ? "Gemini free-tier speech quota is exhausted or rate limited. Wait for Google's quota to reset; no paid fallback was used."
          : "Gemini free-tier speech failed. Check key, model access and quota; no paid fallback was used."
        : "Media generation failed or needs reconciliation. Inspect provider billing/output before retrying this request.",
    );
  }
}
