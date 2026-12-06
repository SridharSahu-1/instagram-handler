import type { Candidate } from "./suggestions";
export type EvergreenSeed = {
  topic: string;
  hook: string;
  angle: string;
  format: Candidate["format"];
};
const seed = (topic: string, angle: string): EvergreenSeed => ({
  topic,
  hook: topic,
  angle,
  format: "reel",
});
const science = [
  seed(
    "Why does your recorded voice sound different?",
    "Open with hearing your own voice note. Explain air and bone conduction, then return to that familiar experience. Verify the mechanism before scripting.",
  ),
  seed(
    "Why does a metal spoon feel colder than a wooden one?",
    "Compare two objects in the same room. Explain heat transfer with a close-up demonstration, not an invented temperature measurement.",
  ),
  seed(
    "Why do wet roads look darker?",
    "Show the same surface dry and wet. Explain the supported light-scattering mechanism with an exact visual comparison.",
  ),
  seed(
    "Why do soap bubbles show rainbow colours?",
    "Start with the shifting colours on one bubble, explain thin-film interference simply, and end on the changing thickness.",
  ),
  seed(
    "Why does the Moon look bigger near the horizon?",
    "Show the observation and explain the distinction between apparent size and actual size. Keep uncertainty about perceptual mechanisms explicit.",
  ),
];
const technology = [
  seed(
    "Why can a confident AI answer still be wrong?",
    "Use a clearly labeled illustrative example, explain prediction versus verification, and end with one practical checking step.",
  ),
  seed(
    "Why does your phone get warm while charging?",
    "Start with a familiar phone, explain energy loss as heat, and avoid unsupported safety or battery-health advice.",
  ),
  seed(
    "Why does airplane mode save battery?",
    "Follow a phone searching for a signal. Explain only the supported radio-usage mechanism, without inventing battery percentages.",
  ),
  seed(
    "How does noise cancellation make a train ride quieter?",
    "Begin with a familiar sound, explain opposing pressure changes, and show why some noises remain.",
  ),
];
const psychology = [
  seed(
    "Why do we forget why we entered a room?",
    "Begin at a doorway, explain the researched context-change effect cautiously, and distinguish a possible explanation from a universal rule.",
  ),
  seed(
    "Why is it hard to stop watching short videos?",
    "Show the next-swipe decision and explain attention and uncertainty without medical diagnoses or invented brain statistics.",
  ),
  seed(
    "Why does a song get stuck in your head?",
    "Start with a repeating tune, explain what research supports about earworms, and keep individual differences visible.",
  ),
  seed(
    "Why do unfinished tasks keep coming back to mind?",
    "Use a half-written message as the example. Check the research and its limitations before explaining the effect.",
  ),
];
const history = [
  seed(
    "Why are there 60 minutes in an hour?",
    "Connect a familiar clock to historical number systems. Verify the historical chain and avoid attributing it to one invented event.",
  ),
  seed(
    "Why do old maps leave some places blank?",
    "Choose a properly sourced historical map. Explain the specific mapmaker's knowledge and purpose rather than generalizing every map.",
  ),
  seed(
    "How did people keep food cool before refrigerators?",
    "Choose one documented technique and place. Explain its physical mechanism with relevant source imagery.",
  ),
  seed(
    "Why do calendars need leap days?",
    "Use a calendar and Earth's orbit to explain the mismatch, with source-checked numbers only.",
  ),
];
export function evergreenSeeds(pillar: string): EvergreenSeed[] {
  if (/psycholog|behavio|memory|human|मन|व्यवहार/i.test(pillar))
    return psychology;
  if (/history|culture|इतिहास|संस्कृति/i.test(pillar)) return history;
  if (/technolog|\bai\b|coding|software|तकनीक/i.test(pillar)) return technology;
  if (/science|space|everyday|physics|विज्ञान|अंतरिक्ष/i.test(pillar))
    return science;
  // Unknown niches receive no made-up template recommendations.
  return [];
}
