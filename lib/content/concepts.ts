import { z } from "zod";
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
  narration: z.string().min(30).max(1500),
  subtitleSegments: z
    .array(
      z.object({
        spoken: z.string().trim().min(1).max(300),
        caption: z.string().trim().min(1).max(200),
      }),
    )
    .min(2)
    .max(12)
    .optional(),
  visualDirection: z.string().max(500),
  hypothesis: z.string().min(10).max(300),
  sourceUrls: z.array(z.url()).min(1).max(10),
});
export type Concept = z.infer<typeof conceptSchema>;
export const conceptPackSchema = z.object({
  concepts: z.array(conceptSchema).length(3),
});
export function validateEvidence(concepts: Concept[], sources: Source[]) {
  const allowed = new Set(sources.map((s) => s.url));
  for (const c of concepts) {
    if (c.sourceUrls.some((url) => !allowed.has(url)))
      throw new Error("A generated concept cites an unverified source");
    if (
      /guaranteed.{0,20}(viral|views|followers)|100%.{0,20}(viral|success)/i.test(
        `${c.hook} ${c.caption}`,
      )
    )
      throw new Error("Unsupported guarantee in generated content");
  }
}
