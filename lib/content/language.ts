import type { Brand } from "./brand";
import type { Concept } from "./concepts";
import { createHash } from "node:crypto";
import { maxReelWords } from "./reel-options";
import { narrationSegments } from "../media/video";

export type TextStyle = "Original" | "English" | "Romanized Hindi";
export function textStyle(
  policy: Brand["captionLanguage"],
  topic: string,
): TextStyle {
  if (policy === "Mixed")
    return createHash("sha256").update(topic.trim().toLowerCase()).digest()[0] %
      4 ===
      3
      ? "Romanized Hindi"
      : "English";
  return policy ?? "Original";
}
export function captionPlan(brand: Brand, topic: string) {
  return {
    post: textStyle(brand.captionLanguage, topic),
    subtitles: textStyle(brand.subtitleLanguage, topic),
  };
}
export function captionInstructions(
  plan: ReturnType<typeof captionPlan>,
  format: string,
) {
  const describe = (style: TextStyle) =>
    style === "Romanized Hindi"
      ? "natural Hindi written with English/Latin letters, such as Aaj kuch naya seekhte hain; no Devanagari"
      : style === "English"
        ? "English, using Latin letters; no Devanagari"
        : "the brand language";
  return (
    `Write the Instagram caption, opening hook and slide text in ${describe(plan.post)}. ` +
    (format === "reel" && plan.subtitles !== "Original"
      ? `Provide subtitleSegments pairing each spoken segment (1–12 words) with an accurate translation in ${describe(plan.subtitles)}. Each subtitle must have at most 24 words. Concatenating spoken segments with spaces must reproduce narration exactly. Preserve facts and meaning in translation; do not transliterate when English is requested. `
      : "")
  );
}
export function validateCaption(concept: Concept, style: TextStyle) {
  if (style !== "Original" && /\p{Script=Devanagari}/u.test(concept.caption))
    throw new Error(
      "Post captions must use English letters; keep the Hindi transcript in narration",
    );
}
export function reelTextSegments(
  concept: Concept,
  style: TextStyle,
  extended = false,
) {
  const maxWords = extended ? maxReelWords : 100;
  if (!concept.subtitleSegments) {
    if (style !== "Original")
      throw new Error(
        "Translated video subtitles are missing; regenerate or review this concept before rendering",
      );
    return narrationSegments(concept.narration, maxWords).map((text) => ({
      spoken: text,
      caption: text,
    }));
  }
  const normalize = (text: string) => text.trim().replace(/\s+/gu, " ");
  narrationSegments(concept.narration, maxWords); // Preserve the existing total narration limits.
  if (
    normalize(concept.subtitleSegments.map((s) => s.spoken).join(" ")) !==
    normalize(concept.narration)
  )
    throw new Error(
      "Spoken segments must match the narration exactly; review voice and subtitle pairs",
    );
  for (const segment of concept.subtitleSegments) {
    if (
      segment.spoken.trim().split(/\s+/u).length > 12 ||
      segment.caption.trim().split(/\s+/u).length > 24
    )
      throw new Error(
        "Keep voice segments within 12 words and subtitles within 24 words",
      );
    if (style !== "Original" && /\p{Script=Devanagari}/u.test(segment.caption))
      throw new Error(
        "English and Romanized Hindi subtitles must use English letters",
      );
  }
  return concept.subtitleSegments;
}

export const isHindi = (language: string) =>
  /^(hindi|hi(?:-IN)?|हिन्दी|हिंदी)$/iu.test(language.trim());

export function narrationInstructions(language: string, hasTarget = false) {
  const length = hasTarget ? "" : " Use 15–100 words.";
  return isHindi(language)
    ? "Write narration in natural spoken Hindi using Devanagari. English technical terms are allowed when useful, but the explanation must remain primarily Hindi. Use a relatable analogy and a clear takeaway. Do not put voice directions in the spoken transcript." +
        length
    : `Write narration in ${language}. Do not put voice directions in the spoken transcript.${length}`;
}

export function validateNarrationLanguage(
  concepts: Concept[],
  language: string,
) {
  if (!isHindi(language)) return;
  for (const concept of concepts) {
    const letters = concept.narration.match(/\p{L}/gu) ?? [];
    const hindi = letters.filter((letter) =>
      /\p{Script=Devanagari}/u.test(letter),
    ).length;
    if (!letters.length || hindi / letters.length < 0.5)
      throw new Error(
        "Hindi narration must be written primarily in Devanagari; review or regenerate the script",
      );
  }
}

export function speechStyle(brand: Brand) {
  return `Natural ${brand.language} narration at normal conversational speed. No slow or dramatic delivery, no artificial pauses or stretching. ${brand.narrator}. ${brand.tone}. Read the supplied transcript exactly; voice directions are not spoken content.`;
}
