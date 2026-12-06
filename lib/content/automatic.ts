import { z } from "zod";
import { randomUUID } from "node:crypto";
import type { Database } from "../db";
import { env } from "../env";
import { generateIdea, type Idea } from "./generate";
import { sourceSchema } from "./concepts";
import { paused } from "./drafts";
import { freeResearch } from "../research/free-research";
import { suggestionById } from "../research/discovery";
import { type Job, enqueue } from "../jobs/queue";
import { Deferred } from "../jobs/deferred";
import { prepareAutomaticVisual } from "../media/automatic-visuals";
import { minReelSeconds, maxReelSeconds } from "./reel-options";
import { requestProduction } from "../media/production";

export const automaticInput = z.object({
  requestId: z.uuid(),
  topic: z.string().trim().min(1).max(180),
  format: z.enum(["image", "carousel", "reel"]),
  accountId: z.string().min(1).max(200),
  candidateId: z.string().max(200).optional(),
  ideaId: z.uuid().optional(),
  reel: z
    .object({
      targetSeconds: z.number().int().min(minReelSeconds).max(maxReelSeconds),
      visualStyle: z.enum(["footage", "photographic", "animated_cat"]),
    })
    .strict()
    .optional(),
});
export async function queueAutomatic(
  db: Database,
  input: z.infer<typeof automaticInput>,
) {
  if (input.reel && (input.format !== "reel" || input.ideaId))
    throw new Error("Choose Reel settings when starting a new Reel.");
  if (await paused(db))
    throw new Error("Production is paused. Resume it in Settings first.");
  if (
    env().PROVIDER_MODE === "live" &&
    (process.env.FREE_LLM_MODE !== "1" ||
      process.env.GEMINI_FREE_TIER_ONLY !== "1")
  )
    throw new Error(
      "Automatic generation requires the configured free model and speech modes. Paid fallback is disabled.",
    );
  if (
    !(
      await db.query(
        "SELECT id FROM accounts WHERE id=$1 AND state='connected'",
        [input.accountId],
      )
    ).length
  )
    throw new Error("Choose a connected account first");
  return db.transaction(async (tx) => {
    if (input.ideaId) {
      if (
        !(
          await tx.query(
            "SELECT id FROM ideas WHERE id=$1 AND state IN ('concept_review','concept_selected') FOR UPDATE",
            [input.ideaId],
          )
        ).length
      )
        throw new Error(
          "This concept cannot be changed after production starts",
        );
      const [active] = await tx.query<{ id: string }>(
        "SELECT id FROM jobs WHERE type='automatic' AND payload->>'ideaId'=$1 AND status IN ('queued','running') LIMIT 1",
        [input.ideaId],
      );
      if (active) return active.id;
    }
    return enqueue(tx, "automatic", input, `automatic:${input.requestId}`);
  });
}
export async function prepareAutomatic(
  db: Database,
  job: Job,
  assertLease: () => Promise<void>,
) {
  if (
    env().PROVIDER_MODE === "live" &&
    (process.env.FREE_LLM_MODE !== "1" ||
      process.env.GEMINI_FREE_TIER_ONLY !== "1")
  )
    throw new Error(
      "Automatic generation requires the configured free model and speech modes. Paid fallback is disabled.",
    );
  const input = automaticInput.parse(job.payload);
  let ideaId = input.ideaId;
  if (!ideaId) {
    await assertLease();
    const saved = z
      .object({
        id: z.uuid(),
        topic: z.string(),
        sources: z.array(sourceSchema).optional(),
        discovery: z
          .object({
            hook: z.string(),
            angle: z.string(),
            score: z.number(),
            kind: z.string(),
            reasons: z.array(z.string()),
          })
          .optional(),
      })
      .safeParse(job.payload.preparation);
    const candidate =
      !saved.success && input.candidateId
        ? await suggestionById(db, input.candidateId)
        : undefined;
    const sources = saved.success
      ? saved.data.sources
      : input.reel?.visualStyle === "animated_cat"
        ? []
        : env().PROVIDER_MODE === "mock"
          ? undefined
          : candidate?.sources.length
            ? candidate.sources.map((s) => sourceSchema.parse(s))
            : await freeResearch(input.topic);
    const preparation = saved.success
      ? saved.data
      : {
          id: randomUUID(),
          topic: candidate?.topic ?? input.topic,
          sources,
          discovery: candidate
            ? {
                hook: candidate.hook,
                angle: candidate.angle,
                score: candidate.score,
                kind: candidate.kind,
                reasons: candidate.reasons,
              }
            : undefined,
        };
    if (!saved.success) {
      await assertLease();
      await db.query(
        "UPDATE jobs SET payload=payload||$3::jsonb WHERE id=$1 AND lease_token=$2",
        [job.id, job.lease_token, JSON.stringify({ preparation })],
      );
    }
    ideaId = await generateIdea(
      db,
      preparation.topic,
      input.format,
      sources,
      preparation.discovery,
      true,
      preparation.id,
      input.reel,
    );
    await assertLease();
    await db.transaction(async (tx) => {
      await tx.query(
        "UPDATE ideas SET state='concept_selected',brief=brief||$2::jsonb WHERE id=$1",
        [
          ideaId,
          JSON.stringify({
            chosen: 0,
            automaticGeneration: {
              jobId: job.id,
              selectedBy: "automatic",
              finalOwnerReviewRequired: true,
            },
          }),
        ],
      );
      await tx.query(
        "UPDATE jobs SET payload=payload||$3::jsonb WHERE id=$1 AND lease_token=$2",
        [job.id, job.lease_token, JSON.stringify({ ideaId })],
      );
    });
    throw new Deferred(
      "Concept saved. Preparing matching visuals next.",
      new Date(),
    );
  }
  const [idea] = await db.query<Idea>("SELECT * FROM ideas WHERE id=$1", [
    ideaId,
  ]);
  if (!idea) throw new Error("Automatic generation idea not found");
  if (["producing", "produced"].includes(idea.state)) return;
  if (idea.state === "concept_review") {
    idea.state = "concept_selected";
    idea.brief.chosen = 0;
    await db.query(
      "UPDATE ideas SET state='concept_selected',brief=brief||'{\"chosen\":0}'::jsonb WHERE id=$1 AND state='concept_review'",
      [idea.id],
    );
  }
  if (idea.state !== "concept_selected")
    throw new Error("Select a concept before automatic generation");
  await db.query(
    "UPDATE ideas SET brief=brief||$2::jsonb WHERE id=$1 AND state='concept_selected'",
    [
      idea.id,
      JSON.stringify({
        automaticGeneration: {
          jobId: job.id,
          selectedBy: "automatic",
          finalOwnerReviewRequired: true,
        },
      }),
    ],
  );
  if (!(await prepareAutomaticVisual(db, idea, assertLease)))
    throw new Deferred("Visual saved. Preparing the next scene.", new Date());
  await assertLease();
  await requestProduction(db, idea.id, input.accountId);
}
