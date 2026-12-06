import { createHash } from "node:crypto";
import { z } from "zod";
import type { Database } from "../db";
import type { Idea } from "../content/generate";
import type { Brand } from "../content/brand";
import { captionPlan, reelTextSegments } from "../content/language";
import { getAsset, type Asset } from "./store";
import { wrap } from "./images";
import { skySubjectForSpeech } from "./storyboard";
import { maxReelSegments, type ReelOptions } from "../content/reel-options";
import { diagramSchema, diagramVersion } from "./diagrams";

export const productionStandard = "photographic-native-speech-v1";
export const productionInstructions =
  "Use relevant photographic imagery for concrete subjects and clearly labeled explanatory diagrams for abstract relationships that photographs cannot show. Match each exact statement; do not substitute generic office imagery or decorative diagrams. Never present illustrative or generated imagery as proof of a real event. Reel narration must use a normal conversational pace, with a separate, accurate subtitle for each spoken segment. Never slow speech or invent facts to fill a runtime. Preserve factual limitations and source provenance. This is the owner's default for every post, carousel and Reel.";
export const maxVisualUpload = 3 * 1024 * 1024;
const bindingSchema = z.object({
  key: z.string().regex(/^[a-f0-9]{64}:\d+$/),
  assetId: z.uuid(),
  subject: z.string().trim().min(3).max(180),
  reviewedAt: z.string().datetime(),
  standard: z.literal(productionStandard),
  reviewer: z.enum(["owner", "automatic"]).default("owner"),
  reviewModel: z.string().optional(),
});
export type VisualBinding = z.infer<typeof bindingSchema>;
export type VisualUnit = {
  index: number;
  key: string;
  reference: string;
  caption: string;
  spoken?: string;
  title: string;
  body: string;
};
export function visualUnits(idea: Idea, brand: Brand): VisualUnit[] {
  const concept = idea.concepts[Number(idea.brief.chosen)];
  if (!concept) throw new Error("Select a concept before reviewing visuals");
  const writing = captionPlan(brand, idea.topic);
  const hash = createHash("sha256")
    .update(
      JSON.stringify({
        format: idea.format,
        concept,
        language: brand.language,
        writing,
      }),
    )
    .digest("hex");
  if (idea.format === "reel")
    return reelTextSegments(
      concept,
      writing.subtitles,
      Boolean(idea.brief.reel),
    ).map((p, index) => ({
      index,
      key: `${hash}:${index}`,
      reference: p.spoken,
      spoken: p.spoken,
      caption: p.caption,
      title: p.caption.slice(0, 70),
      body: "",
    }));
  const slides =
    idea.format === "image"
      ? [{ title: concept.hook, body: concept.payoff }]
      : concept.slides;
  return slides.map((slide, index) => ({
    index,
    key: `${hash}:${index}`,
    reference: `${slide.title}\n${slide.body}`,
    caption: concept.caption,
    ...slide,
  }));
}
export function visualBindings(idea: Idea): VisualBinding[] {
  const result = z
    .array(bindingSchema)
    .max(maxReelSegments)
    .safeParse(idea.brief.reviewedVisuals ?? []);
  return result.success ? result.data : [];
}
export function needsPhotographicVisuals(idea: Idea) {
  return !idea.mock;
}
export function missingVisuals(idea: Idea, brand: Brand) {
  const bindings = new Map(visualBindings(idea).map((b) => [b.key, b]));
  return visualUnits(idea, brand).filter((unit) => !bindings.has(unit.key));
}
export type ReviewedVisual = {
  unit: VisualUnit;
  binding: VisualBinding;
  asset: Asset;
};
function checkDiagramSource(asset: Asset, key: string) {
  if (asset.metadata.mediaKind !== "diagram") return;
  const review = asset.metadata.automaticReview as
    { unitKey?: string; model?: string } | undefined;
  if (
    asset.metadata.provenance !== "generated" ||
    asset.metadata.illustrative !== true ||
    ![diagramVersion, "explanatory-diagram-v1"].includes(
      String(asset.metadata.diagramVersion),
    ) ||
    asset.metadata.unitKey !== key ||
    review?.unitKey !== key ||
    !review.model ||
    !diagramSchema.safeParse(asset.metadata.diagram).success
  )
    throw new Error(
      "The explanatory diagram needs a valid review for this exact statement",
    );
}
export async function reviewedVisuals(
  db: Database,
  idea: Idea,
  brand: Brand,
): Promise<ReviewedVisual[]> {
  const units = visualUnits(idea, brand),
    bindings = new Map(visualBindings(idea).map((b) => [b.key, b]));
  const results: ReviewedVisual[] = [];
  for (const unit of units) {
    if (
      idea.format !== "reel" &&
      (wrap(unit.title, 24).length > 3 || wrap(unit.body, 40).length > 4)
    )
      throw new Error(
        "Shorten the headline and body for the photographic layout before rendering",
      );
    const binding = bindings.get(unit.key);
    if (!binding)
      throw new Error(
        `Add and review a matching photograph or clip for ${idea.format === "reel" ? "sentence" : "slide"} ${unit.index + 1} before rendering`,
      );
    const asset = await getAsset(db, binding.assetId);
    checkDiagramSource(asset, unit.key);
    if (
      ["footage", "animated_cat"].includes(
        (idea.brief.reel as ReelOptions | undefined)?.visualStyle ?? "",
      ) &&
      asset.mime !== "video/mp4" &&
      (asset.metadata.mediaKind !== "diagram" ||
        (idea.brief.reel as ReelOptions).visualStyle === "animated_cat")
    )
      throw new Error(
        `Scene ${unit.index + 1} needs reviewed moving footage or an approved explanatory diagram`,
      );
    if (
      asset.metadata.visualSource !== true ||
      asset.metadata.privateOriginal !== true ||
      !["image/jpeg", "video/mp4"].includes(asset.mime) ||
      (idea.format !== "reel" && asset.mime !== "image/jpeg")
    )
      throw new Error("Select a valid private visual source");
    if (
      !["original", "licensed", "generated"].includes(
        String(asset.metadata.provenance),
      ) ||
      !asset.metadata.credit
    )
      throw new Error("Visual provenance and credit are required");
    if (/sky.*blue|blue.*sky/i.test(idea.topic)) {
      const expected = skySubjectForSpeech(
        unit.spoken ?? unit.reference,
        unit.spoken ? unit.caption : unit.reference,
      );
      if (
        expected &&
        skySubjectForSpeech(binding.subject, binding.subject) !== expected
      )
        throw new Error(
          `Visual ${unit.index + 1} does not match the narrated subject`,
        );
    }
    results.push({ unit, binding, asset });
  }
  return results;
}
export async function saveVisualBinding(
  db: Database,
  ideaId: string,
  key: string,
  assetId: string,
  subject: string,
  automaticReview?: { model: string },
) {
  return db.transaction(async (tx) => {
    const [idea] = await tx.query<Idea>(
      "SELECT * FROM ideas WHERE id=$1 FOR UPDATE",
      [ideaId],
    );
    if (!idea || idea.state !== "concept_selected")
      throw new Error("Visuals can only change before production starts");
    const { getBrand } = await import("../content/brand");
    const brand = await getBrand(tx);
    if (!brand) throw new Error("Complete brand setup");
    if (!visualUnits(idea, brand).some((u) => u.key === key))
      throw new Error(
        "The text changed. Reload and review the updated visual statement",
      );
    const binding = bindingSchema.parse({
      key,
      assetId,
      subject,
      reviewedAt: new Date().toISOString(),
      standard: productionStandard,
      reviewer: automaticReview ? "automatic" : "owner",
      ...(automaticReview ? { reviewModel: automaticReview.model } : {}),
    });
    const currentKeys = new Set(visualUnits(idea, brand).map((u) => u.key));
    const updated = {
      ...idea,
      brief: {
        ...idea.brief,
        reviewedVisuals: [
          ...visualBindings(idea).filter(
            (b) => b.key !== key && currentKeys.has(b.key),
          ),
          binding,
        ],
      },
    };
    // Check media ownership/provenance and known subject mismatches without requiring other slots yet.
    const asset = await getAsset(tx, assetId);
    checkDiagramSource(asset, key);
    if (
      asset.metadata.visualSource !== true ||
      asset.metadata.privateOriginal !== true ||
      (idea.format !== "reel" && asset.mime !== "image/jpeg")
    )
      throw new Error("Use a valid photographic source for this format");
    const unit = visualUnits(idea, brand).find((u) => u.key === key)!;
    if (/sky.*blue|blue.*sky/i.test(idea.topic)) {
      const expected = skySubjectForSpeech(
        unit.spoken ?? unit.reference,
        unit.spoken ? unit.caption : unit.reference,
      );
      if (expected && skySubjectForSpeech(subject, subject) !== expected)
        throw new Error(
          "This visual subject does not match the spoken sentence",
        );
    }
    await tx.query("UPDATE ideas SET brief=brief||$2::jsonb WHERE id=$1", [
      ideaId,
      JSON.stringify({ reviewedVisuals: updated.brief.reviewedVisuals }),
    ]);
    await tx.query(
      "INSERT INTO audit_logs(action,detail) VALUES('visual_reviewed',$1::jsonb)",
      [
        JSON.stringify({
          ideaId,
          key,
          assetId,
          subject,
          standard: productionStandard,
          reviewer: binding.reviewer,
          reviewModel: binding.reviewModel,
        }),
      ],
    );
  });
}
