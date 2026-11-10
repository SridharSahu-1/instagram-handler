import type { Database } from "../db";
import { observations, median } from "./reporting";
import { getBrand } from "../content/brand";
import { observedWindow, type WindowStat } from "./timing";
export const MODEL_VERSION = "reach-v1";
export async function learnedStats(db: Database, accountId?: string) {
  const [rows, records] = await Promise.all([
    observations(db),
    db.query<{
      reward: number;
      observation: { hour: number | null; accountId?: string };
    }>(
      "SELECT reward,observation FROM learning_evaluations WHERE model_version=$1",
      [MODEL_VERSION],
    ),
  ]);
  const eligible = rows.filter(
    (r) =>
      (!accountId || r.account_id === accountId) &&
      r.age_hours >= 72 &&
      r.age_hours <= 96 &&
      r.metrics.reach !== null &&
      r.brief.trial !== true &&
      r.brief.paid !== true,
  );
  const relevant = records.filter(
    (r) => !accountId || r.observation.accountId === accountId,
  );
  return {
    maturePosts: eligible.length,
    stats: [8, 13, 19].map((hour) => ({
      hour,
      wins: relevant.filter(
        (r) => r.observation.hour === hour && r.reward === 1,
      ).length,
      losses: relevant.filter(
        (r) => r.observation.hour === hour && r.reward === 0,
      ).length,
    })),
  };
}
export async function evaluate(db: Database, accountId?: string) {
  return db.transaction(async (tx) => {
    await tx.query("SELECT key FROM settings WHERE key='brand' FOR UPDATE");
    return recompute(tx, accountId);
  });
}
async function recompute(db: Database, accountId?: string) {
  const brand = await getBrand(db);
  if (!brand) return { stats: [] as WindowStat[], maturePosts: 0 };
  const rows = (await observations(db)).filter(
    (r) =>
      (!accountId || r.account_id === accountId) &&
      r.age_hours >= 72 &&
      r.age_hours <= 96 &&
      r.metrics.reach !== null &&
      r.brief.trial !== true &&
      r.brief.paid !== true,
  );
  await db.query("DELETE FROM learning_evaluations WHERE model_version=$1", [
    MODEL_VERSION,
  ]);
  const chronological = [...rows].reverse();
  for (let i = 0; i < chronological.length; i++) {
    const row = chronological[i],
      prior = chronological
        .slice(0, i)
        .filter(
          (r) =>
            r.format === row.format &&
            r.account_id === row.account_id &&
            r.durationBand === row.durationBand,
        )
        .slice(-30);
    const baseline = median(
      prior.flatMap((r) => (r.metrics.reach === null ? [] : [r.metrics.reach])),
    );
    if (prior.length < 5 || baseline === null || baseline <= 0) continue;
    const reward = row.metrics.reach! > baseline ? 1 : 0;
    await db.query(
      `INSERT INTO learning_evaluations(media_id,model_version,checkpoint,reward,observation) VALUES($1,$2,'72h',$3,$4::jsonb)
      ON CONFLICT(media_id,model_version) DO UPDATE SET reward=excluded.reward,observation=excluded.observation,evaluated_at=now()`,
      [
        row.id,
        MODEL_VERSION,
        reward,
        JSON.stringify({
          format: row.format,
          pillar: row.brief.pillar,
          baseline,
          reach: row.metrics.reach,
          hour: observedWindow(new Date(row.published_at), brand.timezone),
          accountId: row.account_id,
          durationBand: row.durationBand,
        }),
      ],
    );
  }
  // Recompute from evaluations, never increment counters each time snapshots are polled.
  const records = await db.query<{
    reward: number;
    observation: { hour: number };
  }>(
    "SELECT reward,observation FROM learning_evaluations WHERE model_version=$1",
    [MODEL_VERSION],
  );
  const stats = [8, 13, 19].map((hour) => ({
    hour,
    wins: records.filter((r) => r.observation.hour === hour && r.reward === 1)
      .length,
    losses: records.filter((r) => r.observation.hour === hour && r.reward === 0)
      .length,
  }));
  return { stats, maturePosts: rows.length };
}
