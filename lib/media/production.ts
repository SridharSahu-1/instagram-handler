import { createHash } from "node:crypto";
import sharp from "sharp";
import type { Database } from "../db";
import { env } from "../env";
import { type Idea } from "../content/generate";
import { getBrand } from "../content/brand";
import { createDraft } from "../content/drafts";
import { enqueue } from "../jobs/queue";
import { renderSlide, validateImage } from "./images";
import { storeAsset, getAsset, assetBytes } from "./store";
import { geminiMedia } from "./gemini";
import { geminiFreeTierOnly } from "../costs/gemini-free-tier";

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
    // Snapshot the creative direction so retries do not render a changed brand under an old key.
    await tx.query(
      "UPDATE ideas SET state='producing',brief=brief||$2::jsonb WHERE id=$1",
      [ideaId, JSON.stringify({ productionBrand: brand, accountId })],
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
  let art: Buffer | undefined;
  if (env().PROVIDER_MODE === "live" && !geminiFreeTierOnly()) {
    const key = `art:${idea.id}`;
    let artId = await cachedAsset(db, key);
    if (!artId) {
      await assertLease();
      const generated = await geminiMedia(db, {
        subject: ideaId,
        key,
        type: "image",
        prompt: `Create an original illustration with no text for: ${concept.visualDirection}. Topic: ${idea.topic}. No logos, watermarks, or copied artwork.`,
      });
      artId = await rememberAsset(
        db,
        key,
        await sharp(generated.bytes, { limitInputPixels: 25000000 })
          .jpeg()
          .toBuffer(),
        "image/jpeg",
        "gemini",
        { privateOriginal: true, providerId: generated.providerId },
      );
    }
    art = await assetBytes(await getAsset(db, artId));
  }
  const slides =
    idea.format === "image"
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
    const key = `slide:${ideaId}:${i}:${createHash("sha256").update(JSON.stringify(slides[i])).digest("hex").slice(0, 12)}`;
    let id = await cachedAsset(db, key);
    if (!id) {
      const bytes = await renderSlide({
        brand,
        slide: slides[i],
        index: i,
        total: slides.length,
        art: i === 0 ? art : undefined,
        fixture: idea.mock,
      });
      const metadata = await validateImage(bytes);
      id = await rememberAsset(
        db,
        key,
        bytes,
        "image/jpeg",
        "template",
        metadata,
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
          fixture: idea.mock,
          generatedMedia: true,
          sourceReview: "owner_review_required",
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
