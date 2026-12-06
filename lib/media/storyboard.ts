export type SkySubject = "sunlight" | "scattering" | "sky";

function subjectIn(text: string): SkySubject | undefined {
  // This is a bounded routing rule for the sky explainer, not semantic verification.
  // Unknown or Earth-related narration gets neutral visuals instead of guessed footage.
  if (/पृथ्वी|धरती|\bearth\b/iu.test(text)) return;
  if (/बिखेर|बिखर|scatter|molecule|अणु/iu.test(text)) return "scattering";
  if (/सूरज|सूर्य|\bsun(?:light)?\b|solar|white light/iu.test(text))
    return "sunlight";
  if (/आसमान|आकाश|\bsky\b/iu.test(text)) return "sky";
}
export function skySubjectForSpeech(
  spoken: string,
  caption: string,
): SkySubject | undefined {
  const spokenSubject = subjectIn(spoken);
  const captionSubject = subjectIn(caption);
  if (spokenSubject && captionSubject && spokenSubject !== captionSubject)
    throw new Error(
      "Spoken narration and translated caption describe different visual subjects; review this segment",
    );
  return spokenSubject;
}
export const skySubjectPhase: Record<SkySubject, number> = {
  sunlight: 0,
  scattering: 1,
  sky: 2,
};
