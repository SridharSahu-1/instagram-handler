import { createHash } from "node:crypto";
import type { Database } from "../db";
import { env } from "../env";
import type { Idea } from "../content/generate";
import { brandSchema } from "../content/brand";
import { renderSlide } from "./images";
import { cachedAsset, rememberAsset, finishProduction } from "./production";
import { assetBytes, getAsset } from "./store";
import { geminiMedia } from "./gemini";
import {
  defaultFreeSpeechModel,
  geminiFreeTierOnly,
} from "../costs/gemini-free-tier";
import {
  speechStyle,
  validateNarrationLanguage,
  captionPlan,
  validateCaption,
  reelTextSegments,
} from "../content/language";
import { fixtureWav, audioDuration, composeVideo, type Segment } from "./video";
export async function produceReel(
  db: Database,
  ideaId: string,
  accountId: string,
  assertLease: () => Promise<void>,
) {
  const [idea] = await db.query<Idea>("SELECT * FROM ideas WHERE id=$1", [
    ideaId,
  ]);
  if (!idea || idea.state === "produced") return;
  if (idea.state !== "producing" || idea.format !== "reel")
    throw new Error("Reel is not ready for production");
  const brand = brandSchema.parse(idea.brief.productionBrand),
    concept = idea.concepts[Number(idea.brief.chosen)];
  if (!concept) throw new Error("Choose a concept before production");
  validateNarrationLanguage([concept], brand.language);
  const writing = captionPlan(brand, idea.topic);
  validateCaption(concept, writing.post);
  const paired = reelTextSegments(concept, writing.subtitles);
  const finalKey = `reel:${ideaId}`;
  let finalId = await cachedAsset(db, finalKey);
  if (!finalId) {
    const texts = paired.map((segment) => segment.spoken),
      segments: Segment[] = [];
    for (let i = 0; i < texts.length; i++) {
      await assertLease();
      const hash = createHash("sha256")
          .update(
            JSON.stringify({
              text: texts[i],
              language: brand.language,
              style: speechStyle(brand),
              voice: process.env.TTS_VOICE ?? "Kore",
              model:
                process.env.TTS_MODEL ||
                (geminiFreeTierOnly() ? defaultFreeSpeechModel : "fixture"),
            }),
          )
          .digest("hex")
          .slice(0, 12),
        key = `speech:${ideaId}:${i}:${hash}`;
      let audioId = await cachedAsset(db, key);
      if (!audioId) {
        const generated =
          env().PROVIDER_MODE === "mock"
            ? {
                bytes: fixtureWav(
                  Math.max(2, texts[i].split(/\s+/).length / 2.6),
                ),
                providerId: "local-audio-fixture",
              }
            : await geminiMedia(db, {
                subject: ideaId,
                key,
                type: "audio",
                prompt: texts[i],
                speechStyle: speechStyle(brand),
              });
        const duration = await audioDuration(generated.bytes);
        audioId = await rememberAsset(
          db,
          key,
          generated.bytes,
          "audio/wav",
          env().PROVIDER_MODE === "mock" ? "fixture_tone" : "gemini_tts",
          {
            privateOriginal: true,
            duration,
            providerId: generated.providerId,
            transcript: texts[i],
            language: brand.language,
          },
        );
      }
      const audio = await getAsset(db, audioId);
      const scene =
        concept.slides[
          Math.min(
            concept.slides.length - 1,
            Math.floor((i * concept.slides.length) / texts.length),
          )
        ];
      const image = await renderSlide({
        brand,
        slide: scene,
        index: i,
        total: texts.length,
        portrait: true,
        fixture: idea.mock,
      });
      segments.push({
        text: paired[i].caption,
        audio: await assetBytes(audio),
        duration: Number(audio.metadata.duration),
        image,
      });
    }
    await assertLease();
    const rendered = await composeVideo(segments);
    await assertLease();
    finalId = await rememberAsset(
      db,
      finalKey,
      rendered.bytes,
      "video/mp4",
      "ffmpeg",
      {
        duration: rendered.duration,
        width: 1080,
        height: 1920,
        fixture: idea.mock,
        audio: idea.mock
          ? "fixture tone; no synthesized speech"
          : "segment-aligned generated narration",
        captions: rendered.captions,
        narrationLanguage: brand.language,
        subtitleStyle: writing.subtitles,
      },
    );
  }
  let coverId = await cachedAsset(db, `cover:${ideaId}`);
  if (!coverId) {
    const cover = await renderSlide({
      brand,
      slide: {
        title: concept.hook.slice(0, 70),
        body: concept.payoff.slice(0, 280),
      },
      index: 0,
      total: 1,
      portrait: true,
      fixture: idea.mock,
    });
    coverId = await rememberAsset(
      db,
      `cover:${ideaId}`,
      cover,
      "image/jpeg",
      "template",
      { width: 1080, height: 1920 },
    );
  }
  idea.brief.coverId = coverId;
  await db.query("UPDATE ideas SET brief=brief||$2::jsonb WHERE id=$1", [
    ideaId,
    JSON.stringify({ coverId }),
  ]);
  await finishProduction(db, idea, accountId, concept.caption, [finalId]);
}
