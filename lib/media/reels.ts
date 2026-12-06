import { createHash } from "node:crypto";
import type { Database } from "../db";
import { env } from "../env";
import type { Idea } from "../content/generate";
import { brandSchema } from "../content/brand";
import { renderSlide, renderPhotographicPost } from "./images";
import { motionVersion } from "./motion";
import {
  reviewedVisuals,
  needsPhotographicVisuals,
  productionStandard,
} from "./visual-policy";
import { inspectSourceVideo } from "./source-video";
import { skySubjectForSpeech } from "./storyboard";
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
import {
  fixtureWav,
  audioDuration,
  composeVideo,
  joinReelScenes,
  renderReelScene,
  reelSceneFrames,
  stagedReelRenderer,
  type Segment,
} from "./video";
import {
  minReelSeconds,
  maxReelSeconds,
  type ReelOptions,
} from "../content/reel-options";
import { renderCheckpoint } from "./runtime";
import type { StockPhoto } from "./stock-search";
import { renderDiagramPost, diagramSchema } from "./diagrams";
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
  if (
    idea.brief.automaticGeneration &&
    env().PROVIDER_MODE === "live" &&
    !geminiFreeTierOnly()
  )
    throw new Error(
      "Automatic narration requires free-tier mode; paid fallback is disabled",
    );
  if (idea.state !== "producing" || idea.format !== "reel")
    throw new Error("Reel is not ready for production");
  const brand = brandSchema.parse(idea.brief.productionBrand),
    concept = idea.concepts[Number(idea.brief.chosen)];
  if (!concept) throw new Error("Choose a concept before production");
  validateNarrationLanguage([concept], brand.language);
  const writing = captionPlan(brand, idea.topic);
  const reel = idea.brief.reel as ReelOptions | undefined;
  validateCaption(concept, writing.post);
  const paired = reelTextSegments(
    concept,
    writing.subtitles,
    Boolean(idea.brief.reel),
  );
  // Resolve the full storyboard before making any speech provider request.
  const subjects = paired.map((segment) =>
    /sky.*blue|blue.*sky/i.test(idea.topic)
      ? skySubjectForSpeech(segment.spoken, segment.caption)
      : undefined,
  );
  const visuals = needsPhotographicVisuals(idea)
    ? await reviewedVisuals(db, idea, brand)
    : undefined;
  // Decode every source before spending on narration, including later shots.
  const sourceMedia = visuals
    ? await Promise.all(
        visuals.map(async (visual, index) => {
          await assertLease();
          const bytes = await assetBytes(visual.asset);
          const clip =
            visual.asset.mime === "video/mp4" &&
            (!reel || index === 0 || !visual.asset.metadata.automaticReview)
              ? await inspectSourceVideo(bytes)
              : undefined;
          return { visual, bytes, poster: clip?.poster ?? bytes };
        }),
      )
    : undefined;
  const visualHash = createHash("sha256")
    .update(JSON.stringify(visuals?.map((v) => v.binding) ?? "fixture"))
    .digest("hex")
    .slice(0, 16);
  const renderer = reel
    ? `${motionVersion}:${stagedReelRenderer}`
    : motionVersion;
  const finalKey = `reel:${ideaId}:${renderer}:${productionStandard}:${visualHash}`;
  let finalId = await cachedAsset(db, finalKey);
  if (!finalId) {
    const texts = paired.map((segment) => segment.spoken),
      segments: Segment[] = [];
    for (let i = 0; i < texts.length; i++) {
      await assertLease();
      const subject = subjects[i];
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
        renderCheckpoint(150000);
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
      const source = sourceMedia?.[i];
      const stock = source?.visual.asset.metadata.stock as
        StockPhoto | undefined;
      const commonsId = stock?.id.match(/^commons(?:-video)?:(\d+)$/)?.[1];
      const stockCredit =
        reel && stock
          ? {
              credit: `${stock.creator.slice(0, 63)} · ${stock.license} · edited`,
              creditUrl: commonsId
                ? `commons.wikimedia.org/?curid=${commonsId} · ${stock.licenseUrl.replace(/^https:\/\//, "")}`
                : stock.sourceUrl.replace(/^https:\/\//, ""),
            }
          : {};
      segments.push({
        ...(source?.visual.asset.mime === "video/mp4"
          ? {
              video: source.bytes,
              videoSubject: subject,
              credit: `${source.visual.asset.metadata.provenance === "generated" ? "AI-generated illustration" : "Source footage"} · ${String(source.visual.asset.metadata.credit)}`,
            }
          : {
              motion: {
                title: paired[i].caption.slice(0, 70),
                label: brand.niche,
                accent: brand.color,
                index: i,
                total: texts.length,
                kind: subject ? ("scattering" as const) : ("kinetic" as const),
                subject,
                fixture: idea.mock,
                ...(source?.visual.asset.metadata.mediaKind === "diagram"
                  ? {
                      diagram: diagramSchema.parse(
                        source.visual.asset.metadata.diagram,
                      ),
                    }
                  : {}),
                ...(source
                  ? {
                      plate: {
                        image: source.bytes,
                        mime: "image/jpeg" as const,
                        framing:
                          subject === "sunlight"
                            ? ("sunlight" as const)
                            : ("landscape" as const),
                        subject,
                        origin:
                          source.visual.asset.metadata.provenance ===
                          "generated"
                            ? ("generated" as const)
                            : ("photograph" as const),
                        credit: String(source.visual.asset.metadata.credit),
                        diagram:
                          source.visual.asset.metadata.mediaKind === "diagram",
                      },
                    }
                  : {}),
              },
            }),
        ...stockCredit,
        visualAssetId: source?.visual.asset.id,
        visualDescription: source?.visual.binding.subject,
        text: paired[i].caption,
        audio: await assetBytes(audio),
        duration: Number(audio.metadata.duration),
        spoken: paired[i].spoken,
        subject,
      });
    }
    await assertLease();
    let rendered: Awaited<ReturnType<typeof composeVideo>>;
    if (reel) {
      const seconds = segments.reduce(
        (sum, segment) => sum + segment.duration,
        0,
      );
      if (!idea.mock && (seconds < minReelSeconds || seconds > maxReelSeconds))
        throw new Error(
          `Natural narration measured ${seconds.toFixed(1)} seconds. Use a script between ${minReelSeconds} and ${maxReelSeconds} seconds.`,
        );
      const clips: string[] = [];
      let cursor = 0;
      for (const [index, segment] of segments.entries()) {
        const end = cursor + segment.duration;
        const frames = reelSceneFrames(cursor, end);
        cursor = end;
        const key = `scene:${finalKey}:${index}:${frames}`;
        let clipId = await cachedAsset(db, key);
        if (!clipId) {
          await assertLease();
          renderCheckpoint(65000);
          const clip = await renderReelScene(
            segment,
            frames,
            reel.visualStyle !== "photographic",
          );
          await assertLease();
          clipId = await rememberAsset(
            db,
            key,
            clip,
            "video/mp4",
            "reel_scene",
            {
              privateOriginal: true,
              fixture: idea.mock,
              frames,
            },
          );
        }
        clips.push(clipId);
      }
      renderCheckpoint(65000);
      rendered = await joinReelScenes(segments, async (index) => {
        await assertLease();
        return assetBytes(await getAsset(db, clips[index]));
      });
    } else {
      renderCheckpoint(190000);
      rendered = await composeVideo(segments);
    }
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
        renderer,
        ...(reel ? { targetSeconds: reel.targetSeconds } : {}),
        visualStyle:
          reel?.visualStyle === "animated_cat" && sourceMedia
            ? "original 2D character animation"
            : sourceMedia
              ? sourceMedia.some(
                  (s) => s.visual.asset.metadata.mediaKind === "diagram",
                )
                ? reel?.visualStyle === "footage"
                  ? "reviewed moving clips and animated explanatory diagrams"
                  : "reviewed photographs and generated explanatory diagrams"
                : reel?.visualStyle === "footage"
                  ? "reviewed moving clips"
                  : "reviewed photographic scenes and clips"
              : "fixture motion graphics",
        productionStandard,
        timing:
          "native speech clip boundaries; no speed change or duration padding",
        sceneTimeline: rendered.timeline,
      },
    );
  }
  let coverId = await cachedAsset(
    db,
    `cover:${ideaId}:${productionStandard}:${visualHash}`,
  );
  if (!coverId) {
    const coverSource = sourceMedia?.[0];
    const cover =
      coverSource?.visual.asset.metadata.mediaKind === "diagram"
        ? await renderDiagramPost({
            brand,
            title: concept.hook.slice(0, 70),
            body: "",
            art: coverSource.poster,
            index: 0,
            total: 1,
            portrait: true,
          })
        : coverSource
          ? await renderPhotographicPost({
              brand,
              slide: { title: concept.hook.slice(0, 70), body: "" },
              art: coverSource.poster,
              index: 0,
              total: 1,
              credit: String(coverSource.visual.asset.metadata.credit),
              generated:
                coverSource.visual.asset.metadata.provenance === "generated",
              portrait: true,
            })
          : await renderSlide({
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
      `cover:${ideaId}:${productionStandard}:${visualHash}`,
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
