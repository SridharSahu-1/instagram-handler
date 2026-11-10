import { randomUUID } from "node:crypto";
import type { Database } from "../db";
import { engagementRates, type Metrics } from "../instagram/insights";
export type Observation = {
  id: string;
  topic: string;
  format: string;
  published_at: Date;
  checkpoint: string;
  metrics: Metrics;
  brief: Record<string, unknown>;
  age_hours: number;
  manifest: string[];
  account_id?: string;
  durationBand?: string;
};
export function median(values: number[]) {
  if (!values.length) return null;
  const sorted = [...values].sort((a, b) => a - b),
    i = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[i] : (sorted[i - 1] + sorted[i]) / 2;
}
export async function observations(db: Database, checkpoint = "72h") {
  return db.query<Observation>(
    `SELECT m.id,d.topic,d.format,d.account_id,m.published_at,d.brief,d.manifest,s.checkpoint,s.metrics,s.age_hours,
    CASE WHEN d.format<>'reel' THEN 'not-video' WHEN (a.metadata->>'duration') IS NULL THEN 'unknown' WHEN (a.metadata->>'duration')::double precision<=20 THEN 'short' WHEN (a.metadata->>'duration')::double precision<=35 THEN 'medium' ELSE 'long' END AS "durationBand"
    FROM published_media m JOIN drafts d ON d.id=m.draft_id LEFT JOIN assets a ON a.id=(d.manifest->>0) JOIN metric_snapshots s ON s.media_id=m.id WHERE m.simulated=false AND s.checkpoint=$1
    ORDER BY m.published_at DESC LIMIT 200`,
    [checkpoint],
  );
}
export function summarize(rows: Observation[]) {
  return ["image", "carousel", "reel"].map((format) => {
    const comparable = rows.filter(
      (r) =>
        r.format === format &&
        r.brief.trial !== true &&
        r.brief.paid !== true &&
        r.age_hours >= 72 &&
        r.age_hours <= 96,
    );
    return {
      format,
      sample: comparable.length,
      medianReach: median(
        comparable.flatMap((r) =>
          r.metrics.reach === null ? [] : [r.metrics.reach],
        ),
      ),
      medianViews: median(
        comparable.flatMap((r) =>
          r.metrics.views === null ? [] : [r.metrics.views],
        ),
      ),
      medianShareRate: median(
        comparable.flatMap((r) => {
          const rate = engagementRates(r.metrics).shares;
          return rate === null ? [] : [rate];
        }),
      ),
    };
  });
}
export async function weeklyReport(db: Database) {
  const summary = summarize(
    (await observations(db)).filter(
      (r) => new Date(r.published_at).getTime() >= Date.now() - 7 * 86400000,
    ),
  );
  const body = {
    createdAt: new Date().toISOString(),
    comparison:
      "72h observations collected between 72 and 96 hours; by format; organic non-trial posts",
    formats: summary,
    notes: summary.some((s) => s.sample >= 5)
      ? [
          "These comparisons are observational. Test a new original hook while keeping audience and format consistent.",
        ]
      : [
          "Insufficient comparable mature posts. Continue balanced experiments; no reliable winner yet.",
        ],
  };
  const id = randomUUID();
  await db.query(
    "INSERT INTO reports(id,kind,body) VALUES($1,'weekly',$2::jsonb)",
    [id, JSON.stringify(body)],
  );
  return body;
}
