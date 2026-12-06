import { productionStandard } from "../media/visual-policy";
import { z } from "zod";
import type { Database } from "../db";
import { env } from "../env";
import { getBrand } from "../content/brand";
import { generateIdea, type Idea } from "../content/generate";
import { discoverIdeas } from "../research/discovery";
export type { Candidate } from "../research/suggestions";
import { critiqueConcept } from "../content/critic";
import { evaluate } from "./evaluate";
import { recommendWindow, nextSlot, localDate, beta } from "./timing";
import { enqueue } from "../jobs/queue";
import { requestProduction } from "../media/production";
import { approveAndSchedule, type Draft } from "../content/drafts";
export const automationSchema = z.object({
  dailyGeneration: z.boolean(),
  autoPublish: z.boolean(),
  accountId: z.string(),
  formats: z
    .array(z.enum(["image", "carousel", "reel"]))
    .min(1)
    .max(3),
});
export type Automation = z.infer<typeof automationSchema>;
export async function getAutomation(db: Database): Promise<Automation | null> {
  const [row] = await db.query<{ value: unknown }>(
    "SELECT value FROM settings WHERE key='automation'",
  );
  return row ? automationSchema.parse(row.value) : null;
}
export async function saveAutomation(db: Database, value: unknown) {
  const config = automationSchema.parse(value);
  if (config.autoPublish) {
    const [pilot] = await db.query<{ n: string }>(
      `SELECT count(*) AS n FROM published_media m JOIN drafts d ON d.id=m.draft_id JOIN approvals a ON a.draft_id=d.id AND a.revision=d.revision
      WHERE m.simulated=false AND d.account_id=$1 AND a.actor='owner'`,
      [config.accountId],
    );
    if (Number(pilot.n) < 5)
      throw new Error(
        "Autopublishing unlocks after five manually approved real posts on this account",
      );
  }
  await db.query(
    "INSERT INTO settings(key,value) VALUES('automation',$1::jsonb) ON CONFLICT(key) DO UPDATE SET value=excluded.value,updated_at=now()",
    [JSON.stringify(config)],
  );
  return config;
}
export async function collectCandidates(db: Database, pillar?: string) {
  return (await discoverIdeas(db, { pillar })).candidates;
}
export async function ensureRecurringJobs(db: Database) {
  const config = await getAutomation(db),
    brand = await getBrand(db);
  if (!config?.dailyGeneration || !brand) return;
  const day = localDate(new Date(), brand.timezone);
  await enqueue(db, "daily_plan", { day }, `daily:${config.accountId}:${day}`);
  const week = Math.floor(Date.now() / (7 * 86400000));
  await enqueue(db, "weekly_report", {}, `weekly:${week}`);
}
export async function planDaily(db: Database) {
  const config = await getAutomation(db),
    brand = await getBrand(db);
  if (!config?.dailyGeneration || !brand) return;
  const [count] = await db.query<{ n: string }>(
    "SELECT count(*) AS n FROM ideas",
  );
  const ordinal = Number(count.n);
  const learned = await evaluate(db, config.accountId),
    records = await db.query<{
      reward: number;
      observation: { format: string; pillar: string };
    }>(
      "SELECT reward,observation FROM learning_evaluations WHERE model_version='reach-v1'",
    );
  const choose = (values: string[], field: "format" | "pillar") =>
    learned.maturePosts < 20 || Math.random() < 0.2
      ? values[ordinal % values.length]
      : values
          .map((value) => ({
            value,
            score: beta(
              records.filter(
                (r) => r.observation[field] === value && r.reward === 1,
              ).length,
              records.filter(
                (r) => r.observation[field] === value && r.reward === 0,
              ).length,
            ),
          }))
          .sort((a, b) => b.score - a.score)[0].value;
  const pillar = choose(brand.pillars, "pillar"),
    format = choose(config.formats, "format") as Idea["format"];
  const candidates = await collectCandidates(db, pillar),
    recent = await db.query<{ topic: string }>(
      "SELECT topic FROM ideas WHERE created_at>now()-interval '30 days'",
    );
  const candidate = candidates.find(
    (c) =>
      c.pillar === pillar &&
      !recent.some((r) => r.topic.toLowerCase() === c.topic.toLowerCase()),
  );
  if (!candidate)
    throw new Error(
      "No fresh, relevant idea was available. This daily slot is skipped.",
    );
  const id = await generateIdea(
    db,
    candidate.topic,
    format,
    candidate.sources.length ? candidate.sources : undefined,
    {
      hook: candidate.hook,
      angle: candidate.angle,
      score: candidate.score,
      kind: candidate.kind,
      reasons: candidate.reasons,
    },
  );
  const [idea] = await db.query<Idea>("SELECT * FROM ideas WHERE id=$1", [id]);
  const conceptIndex = idea.concepts
    .map((c, i) => ({
      i,
      score:
        (c.hook.length <= 120 ? 1 : 0) +
        (c.payoff.length >= 40 ? 1 : 0) +
        (c.sourceUrls.length ? 1 : 0),
    }))
    .sort((a, b) => b.score - a.score)[0].i;
  const quality = await critiqueConcept(
      db,
      id,
      idea.concepts[conceptIndex],
      idea.source_pack,
    ),
    assignment = recommendWindow(learned.stats, learned.maturePosts, ordinal);
  const slot = nextSlot(brand.timezone, assignment.hour);
  await db.query(
    "UPDATE ideas SET state='concept_selected',brief=brief||$2::jsonb WHERE id=$1",
    [
      id,
      JSON.stringify({
        chosen: conceptIndex,
        pillar,
        quality,
        assignment: {
          ...assignment,
          scheduledAt: slot.toISOString(),
          timezone: brand.timezone,
        },
      }),
    ],
  );
  if (!idea.mock) {
    await db.query(
      "INSERT INTO audit_logs(action,detail) VALUES('production_waiting_for_visuals',$1::jsonb)",
      [
        JSON.stringify({
          ideaId: id,
          standard: productionStandard,
          reason: "Owner visual review required before live media production",
        }),
      ],
    );
    return;
  }
  await requestProduction(db, id, config.accountId);
}
export async function maybeAutopublish(db: Database, draftId: string) {
  const config = await getAutomation(db);
  if (
    !config?.autoPublish ||
    env().DRY_RUN === "1" ||
    env().PROVIDER_MODE !== "live"
  )
    return false;
  const [draft] = await db.query<Draft>("SELECT * FROM drafts WHERE id=$1", [
    draftId,
  ]);
  if (
    !draft ||
    draft.state !== "final_review" ||
    draft.account_id !== config.accountId ||
    !config.formats.includes(draft.format) ||
    draft.brief.fixture === true ||
    Boolean(draft.brief.automaticGeneration)
  )
    return false;
  const quality = draft.brief.quality as
      { passed?: boolean; issues?: string[] } | undefined,
    assignment = draft.brief.assignment as { scheduledAt?: string } | undefined;
  if (
    !quality?.passed ||
    quality.issues?.length ||
    !assignment?.scheduledAt ||
    draft.source_pack.length === 0
  )
    return false;
  const [pilot] = await db.query<{ n: string }>(
    `SELECT count(*) AS n FROM published_media m JOIN drafts d ON d.id=m.draft_id JOIN approvals a ON a.draft_id=d.id AND a.revision=d.revision
    WHERE m.simulated=false AND d.account_id=$1 AND a.actor='owner'`,
    [config.accountId],
  );
  if (Number(pilot.n) < 5) return false;
  const at = new Date(assignment.scheduledAt);
  if (at.getTime() < Date.now() + 60000) return false;
  await approveAndSchedule(
    db,
    draft.id,
    draft.revision,
    draft.revision_hash,
    at,
    "autopilot",
  );
  return true;
}
