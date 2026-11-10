import { env } from "../env";
import type { Database } from "../db";
import { enqueue } from "../jobs/queue";
import { accountToken } from "./accounts";
import { graph, InstagramError } from "./client";
export const CHECKPOINTS = {
  "1h": 1,
  "6h": 6,
  "24h": 24,
  "72h": 72,
  "7d": 168,
} as const;
export type Checkpoint = keyof typeof CHECKPOINTS;
export type Metrics = {
  views: number | null;
  reach: number | null;
  likes: number | null;
  comments: number | null;
  shares: number | null;
  saves: number | null;
  watchTimeRaw: number | null;
  skipRate: number | null;
};
export type ApiMetric = {
  name: string;
  values?: { value: unknown }[];
  total_value?: { value: unknown };
};
export function normalizeMetrics(raw: ApiMetric[]): Metrics {
  const get = (name: string) => {
    const item = raw.find((r) => r.name === name),
      value = item?.total_value?.value ?? item?.values?.at(-1)?.value;
    return typeof value === "number" && Number.isFinite(value) && value >= 0
      ? value
      : null;
  };
  return {
    views: get("views"),
    reach: get("reach"),
    likes: get("likes"),
    comments: get("comments"),
    shares: get("shares"),
    saves: get("saved"),
    watchTimeRaw: get("ig_reels_avg_watch_time"),
    skipRate: get("reels_skip_rate"),
  };
}
export function engagementRates(m: Metrics) {
  const rate = (n: number | null) =>
    m.reach !== null && m.reach > 0 && n !== null ? n / m.reach : null;
  return { likes: rate(m.likes), shares: rate(m.shares), saves: rate(m.saves) };
}
export async function ensureMetricJobs(db: Database) {
  const media = await db.query<{ id: string; published_at: Date }>(
    "SELECT id,published_at FROM published_media WHERE simulated=false AND provider='instagram' AND remote_id IS NOT NULL AND published_at>now()-interval '14 days'",
  );
  for (const m of media)
    for (const [checkpoint, hours] of Object.entries(CHECKPOINTS))
      await enqueue(
        db,
        "metrics",
        { mediaId: m.id, checkpoint },
        `metrics:${m.id}:${checkpoint}`,
        new Date(new Date(m.published_at).getTime() + hours * 3600000),
      );
}
export async function collectMetrics(
  db: Database,
  id: string,
  checkpoint: Checkpoint,
) {
  const [origin] = await db.query<{ provider: string }>(
    "SELECT provider FROM published_media WHERE id=$1",
    [id],
  );
  if (origin?.provider === "buffer") return;
  if (!(checkpoint in CHECKPOINTS))
    throw new Error("Unknown insight checkpoint");
  const [media] = await db.query<{
    remote_id: string | null;
    simulated: boolean;
    published_at: Date;
    account_id: string;
    format: string;
  }>(
    "SELECT m.*,d.account_id,d.format FROM published_media m JOIN drafts d ON d.id=m.draft_id WHERE m.id=$1",
    [id],
  );
  if (!media || media.simulated || !media.remote_id) return;
  const token = await accountToken(media.account_id);
  const names = [
    "views",
    "reach",
    "likes",
    "comments",
    "shares",
    "saved",
    ...(media.format === "reel"
      ? ["ig_reels_avg_watch_time", "reels_skip_rate"]
      : []),
  ];
  const raw: ApiMetric[] = [],
    unavailable: Record<string, string> = {};
  for (const name of names) {
    try {
      const response = await graph<{ data: ApiMetric[] }>(
        `${media.remote_id}/insights`,
        token,
        { metric: name },
      );
      raw.push(...(response.data ?? []));
      if (!response.data?.length)
        unavailable[name] = "No data yet or unavailable for this account/media";
    } catch (error) {
      if (error instanceof InstagramError && error.retryable) throw error;
      if (
        error instanceof InstagramError &&
        [190, 102, 401, 403].includes(error.code)
      ) {
        await db.query(
          "UPDATE accounts SET state='needs_reconnect' WHERE id=$1",
          [media.account_id],
        );
        throw new Error("Reconnect the account or grant insights access");
      }
      unavailable[name] =
        "Metric unsupported or permission unavailable; verify capability";
    }
  }
  const age = Math.max(
    0,
    (Date.now() - new Date(media.published_at).getTime()) / 3600000,
  );
  const normalized = normalizeMetrics(raw);
  await db.query(
    `INSERT INTO metric_snapshots(media_id,checkpoint,metrics,raw,unavailable,api_version,age_hours) VALUES($1,$2,$3::jsonb,$4::jsonb,$5::jsonb,$6,$7)
    ON CONFLICT(media_id,checkpoint) DO UPDATE SET metrics=excluded.metrics,raw=excluded.raw,unavailable=excluded.unavailable,observed_at=now(),age_hours=excluded.age_hours`,
    [
      id,
      checkpoint,
      JSON.stringify(normalized),
      JSON.stringify(raw),
      JSON.stringify(unavailable),
      env().META_API_VERSION,
      age,
    ],
  );
}
