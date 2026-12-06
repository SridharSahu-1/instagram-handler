import { z } from "zod";
import { maxReelSegments, maxReelTranscriptLength } from "./reel-options";
export const sourceSchema = z.object({
  title: z.string().min(1).max(300),
  url: z.url(),
  excerpt: z.string().max(12000),
  retrievedAt: z.string(),
  fixture: z.boolean().default(false),
  publishedAt: z.string().datetime().optional(),
  publisher: z.string().max(200).optional(),
  discussionUrl: z.url().optional(),
  traction: z
    .object({
      platform: z.literal("Hacker News"),
      points: z.number().int().nonnegative(),
      comments: z.number().int().nonnegative(),
    })
    .optional(),
});
export type Source = z.infer<typeof sourceSchema>;
export const conceptSchema = z.object({
  hook: z.string().min(10).max(160),
  payoff: z.string().min(15).max(400),
  caption: z.string().max(2200),
  slides: z
    .array(
      z.object({
        title: z.string().min(2).max(70),
        body: z.string().min(5).max(280),
      }),
    )
    .min(1)
    .max(8),
  narration: z.string().min(30).max(maxReelTranscriptLength),
  subtitleSegments: z
    .array(
      z.object({
        spoken: z.string().trim().min(1).max(300),
        caption: z.string().trim().min(1).max(200),
      }),
    )
    .min(2)
    .max(maxReelSegments)
    .optional(),
  visualDirection: z.string().max(500),
  hypothesis: z.string().min(10).max(300),
  sourceUrls: z.array(z.url()).max(10),
});
export type Concept = z.infer<typeof conceptSchema>;
export const conceptPackSchema = z.object({
  concepts: z.array(conceptSchema).length(3),
});
export const automaticConceptPackSchema = z.object({
  concepts: z
    .array(
      conceptSchema.extend({
        hook: z.string().min(10).max(70),
        payoff: z.string().min(15).max(160),
        caption: z.string().max(480),
      }),
    )
    .length(1),
});
export function parseAutomaticConceptPack(data: unknown) {
  // Only descriptive metadata may be derived. Never invent missing narration,
  // translations or citations to make a provider response pass validation.
  if (
    !data ||
    typeof data !== "object" ||
    !("concepts" in data) ||
    !Array.isArray(data.concepts)
  )
    return automaticConceptPackSchema.parse(data);
  const concepts = data.concepts.map((raw) => {
    if (!raw || typeof raw !== "object") return raw;
    const c = { ...raw };
    const firstSlide = Array.isArray(c.slides) ? c.slides[0] : undefined;
    if (
      c.payoff === undefined &&
      typeof firstSlide?.body === "string" &&
      firstSlide.body.length >= 15 &&
      firstSlide.body.length <= 160
    )
      c.payoff = firstSlide.body;
    if (c.visualDirection === undefined)
      c.visualDirection =
        "Find licensed photographs of the actual subjects and inspect each scene before rendering.";
    if (c.hypothesis === undefined)
      c.hypothesis =
        "Test whether a concise sourced explanation gives viewers a clear takeaway.";
    if (
      typeof c.hook === "string" &&
      c.hook.length > 70 &&
      typeof firstSlide?.title === "string" &&
      firstSlide.title.length >= 10 &&
      firstSlide.title.length <= 70
    )
      c.hook = firstSlide.title;
    return c;
  });
  return automaticConceptPackSchema.parse({ concepts });
}
export function validateEvidence(
  concepts: Concept[],
  sources: Source[],
  fiction = false,
) {
  const allowed = new Set(sources.map((s) => s.url));
  for (const c of concepts) {
    if (
      fiction
        ? c.sourceUrls.length > 0
        : !c.sourceUrls.length || c.sourceUrls.some((url) => !allowed.has(url))
    )
      throw new Error("A generated concept cites an unverified source");
    if (
      /guaranteed.{0,20}(viral|views|followers)|100%.{0,20}(viral|success)/i.test(
        `${c.hook} ${c.caption}`,
      )
    )
      throw new Error("Unsupported guarantee in generated content");
  }
}
