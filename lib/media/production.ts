import { createHash } from "node:crypto";
import type { Database } from "../db";
import { type Idea } from "../content/generate";
import { getBrand } from "../content/brand";
import { createDraft } from "../content/drafts";
import { enqueue } from "../jobs/queue";
import { renderSlide, renderPhotographicPost, validateImage } from "./images";
import { storeAsset, assetBytes } from "./store";
import type { StockPhoto } from "./stock-search";
import { renderDiagramPost } from "./diagrams";
import {
  needsPhotographicVisuals,
  reviewedVisuals,
  productionStandard,
} from "./visual-policy";

export async function requestProduction(
  db: Database,
  ideaId: string,
  accountId: string,
) {
  return db.transaction(async (tx) => {
    const [idea] = await tx.query<Idea>(
      "SELECT * FROM ideas WHERE id=$1 FOR UPDATE",
      [ideaId],
    );
    if (!idea || idea.state !== "concept_selected")
      throw new Error("Select and review one concept before rendering");
    const [account] = await tx.query(
      "SELECT id FROM accounts WHERE id=$1 AND state='connected'",
      [accountId],
    );
    if (!account) throw new Error("Select a connected account");
    const brand = await getBrand(tx);
    if (!brand) throw new Error("Complete brand setup first");
    if (needsPhotographicVisuals(idea)) await reviewedVisuals(tx, idea, brand);
    // Snapshot the creative direction so retries do not render a changed brand under an old key.
    await tx.query(
      "UPDATE ideas SET state='producing',brief=brief||$2::jsonb WHERE id=$1",
      [
        ideaId,
        JSON.stringify({
          productionBrand: brand,
          accountId,
          productionStandard,
        }),
      ],
    );
    await enqueue(tx, "produce", { ideaId, accountId }, `produce:${ideaId}`);
  });
}
export async function cachedAsset(db: Database, key: string) {
  const [row] = await db.query<{ id: string }>(
    "SELECT id FROM assets WHERE cache_key=$1",
    [key],
  );
  return row?.id;
}
export async function rememberAsset(
  db: Database,
  key: string,
  bytes: Buffer,
  mime: string,
  origin: string,
  metadata: Record<string, unknown> = {},
) {
  const existing = await cachedAsset(db, key);
  if (existing) return existing;
  const id = await storeAsset(db, bytes, mime, origin, metadata);
  await db.query("UPDATE assets SET cache_key=$2 WHERE id=$1", [id, key]);
  return id;
}
export async function produceImages(
  db: Database,
  ideaId: string,
  accountId: string,
  assertLease: () => Promise<void>,
) {
  const [idea] = await db.query<Idea>("SELECT * FROM ideas WHERE id=$1", [
    ideaId,
  ]);
  if (!idea || idea.state === "produced") return;
  if (idea.state !== "producing")
    throw new Error("Concept is not ready for production");
  const brand = idea.brief.productionBrand as Awaited<
    ReturnType<typeof getBrand>
  >;
  if (!brand) throw new Error("Production brand snapshot is missing");
  if (idea.format === "reel")
    throw new Error("Use the Reel production pipeline for this format");
  const concept = idea.concepts[Number(idea.brief.chosen)];
  if (!concept) throw new Error("Selected concept not found");
  const assets: string[] = [];
  const visuals = needsPhotographicVisuals(idea)
    ? await reviewedVisuals(db, idea, brand)
    : undefined;
  const slides = visuals
    ? visuals.map((v) => ({ title: v.unit.title, body: v.unit.body }))
    : idea.format === "image"
      ? [
          {
            title: concept.hook.slice(0, 70),
            body: concept.payoff.slice(0, 280),
          },
        ]
      : concept.slides;
  if (idea.format === "carousel" && slides.length < 2)
    throw new Error("A carousel requires at least two slides");
  for (let i = 0; i < slides.length; i++) {
    await assertLease();
    const key = `slide:${productionStandard}:${ideaId}:${visuals?.[i].binding.assetId ?? "fixture"}:${i}:${createHash("sha256").update(JSON.stringify(slides[i])).digest("hex").slice(0, 12)}`;
    let id = await cachedAsset(db, key);
    if (!id) {
      const visual = visuals?.[i];
      const bytes =
        visual?.asset.metadata.mediaKind === "diagram"
          ? await renderDiagramPost({
              brand,
              title: slides[i].title,
              body: slides[i].body,
              art: await assetBytes(visual.asset),
              index: i,
              total: slides.length,
            })
          : visual
            ? await renderPhotographicPost({
                brand,
                slide: slides[i],
                index: i,
                total: slides.length,
                art: await assetBytes(visual.asset),
                credit: String(visual.asset.metadata.credit),
                generated: visual.asset.metadata.provenance === "generated",
              })
            : await renderSlide({
                brand,
                slide: slides[i],
                index: i,
                total: slides.length,
                fixture: idea.mock,
              });
      const metadata = await validateImage(bytes);
      id = await rememberAsset(
        db,
        key,
        bytes,
        "image/jpeg",
        visuals ? "photographic_composition" : "template",
        {
          ...metadata,
          productionStandard,
          sourceAssetId: visuals?.[i].asset.id ?? null,
        },
      );
    }
    assets.push(id);
  }
  await assertLease();
  await finishProduction(db, idea, accountId, concept.caption, assets);
}
export async function finishProduction(
  db: Database,
  idea: Idea,
  accountId: string,
  caption: string,
  assets: string[],
) {
  let mediaCredits: StockPhoto[] = [];
  if (idea.brief.automaticGeneration) {
    const rows = await db.query<{
      metadata: {
        mediaKind?: string;
        stock?: StockPhoto;
      };
    }>("SELECT metadata FROM assets WHERE id=ANY($1::text[])", [
      ((idea.brief.reviewedVisuals as { assetId: string }[]) ?? []).map(
        (b) => b.assetId,
      ),
    ]);
    mediaCredits = [
      ...new Map(
        rows.flatMap(({ metadata }) =>
          metadata.stock
            ? [[metadata.stock.sourceUrl, metadata.stock] as const]
            : [],
        ),
      ).values(),
    ];
    const credits = [
      ...new Set(
        rows.flatMap((r) =>
          r.metadata.stock
            ? [
                `${r.metadata.stock.title.slice(0, 35)} — ${r.metadata.stock.creator.slice(0, 45)} (${r.metadata.stock.license}) ${r.metadata.stock.sourceUrl} ${r.metadata.stock.licenseUrl}`,
              ]
            : [],
        ),
      ),
    ];
    if (credits.length) {
      if (idea.format === "reel" && idea.brief.reel)
        caption +=
          "\n\nLicensed illustrative media. Scene credits appear in the video.";
      else
        caption += `\n\nIllustrative photos (cropped/resized):\n${credits.join("\n")}`;
    }
    if (rows.some((row) => row.metadata.mediaKind === "character_animation"))
      caption +=
        "\n\nOriginal fictional story with locally rendered 2D animation.";
    if (rows.some((row) => row.metadata.mediaKind === "diagram"))
      caption +=
        "\n\nIncludes AI-planned, locally rendered explanatory diagrams. Illustrative, not real-world footage or independent evidence.";
    if (caption.length > 2200)
      throw new Error(
        "Caption and required photo credits exceed 2200 characters. Shorten the caption before retrying.",
      );
  }
  return db.transaction(async (tx) => {
    const [existing] = await tx.query<{ id: string }>(
      "SELECT id FROM drafts WHERE idea_id=$1",
      [idea.id],
    );
    if (existing) return existing.id;
    const id = await createDraft(tx, {
      topic: idea.topic,
      format: idea.format,
      accountId,
      caption,
      assets,
    });
    await tx.query(
      "UPDATE drafts SET idea_id=$2,brief=$3::jsonb,source_pack=$4::jsonb WHERE id=$1",
      [
        id,
        idea.id,
        JSON.stringify({
          ...idea.brief,
          ...(mediaCredits.length ? { mediaCredits } : {}),
          fixture: idea.mock,
          generatedMedia: true,
          sourceReview: "owner_review_required",
          productionStandard,
        }),
        JSON.stringify(idea.source_pack),
      ],
    );
    await tx.query(
      "UPDATE ideas SET state='produced',brief=brief||$2::jsonb WHERE id=$1",
      [idea.id, JSON.stringify({ draftId: id })],
    );
    return id;
  });
}
