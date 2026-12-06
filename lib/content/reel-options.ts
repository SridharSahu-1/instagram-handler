export const minReelSeconds = 15;
export const maxReelSeconds = 180;
export const maxReelSegments = 48;
export const maxReelWords = 480;
export const maxReelTranscriptLength = 6000;

export type ReelOptions = {
  targetSeconds: number;
  visualStyle: "footage" | "photographic" | "animated_cat";
};

export function reelScriptTarget(seconds: number) {
  return {
    minWords: Math.max(15, Math.round(seconds * (seconds <= 20 ? 2.25 : 1.9))),
    maxWords: Math.min(maxReelWords, Math.round(seconds * 2.55)),
    minSegments: Math.max(2, Math.ceil(seconds / 6)),
    maxSegments: Math.min(
      maxReelSegments,
      Math.max(4, Math.ceil(seconds / 3.75)),
    ),
  };
}
