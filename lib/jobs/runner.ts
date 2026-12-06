import { database, type Database } from "../db";
import { prepareAutomatic } from "../content/automatic";
import { claim, complete, fail, heartbeat, enqueue } from "./queue";
import { paused } from "../content/drafts";
import {
  Deferred,
  publishScheduled,
  recordPublication,
} from "../instagram/publish";
import { InstagramError } from "../instagram/client";
import { FreeProviderWait } from "../content/free-provider-wait";
import { produceImages } from "../media/production";
import { notifyReview } from "../telegram/bot";
import { produceReel } from "../media/reels";
import {
  collectMetrics,
  ensureMetricJobs,
  type Checkpoint,
} from "../instagram/insights";
import { weeklyReport } from "../learning/reporting";
import {
  ensureRecurringJobs,
  planDaily,
  maybeAutopublish,
} from "../learning/automation";
// Network timeouts and dropped connections; provider quota waits use FreeProviderWait instead.
export function transientError(error: unknown) {
  if (!(error instanceof Error)) return false;
  if (error.name === "TimeoutError" || error.name === "AbortError") return true;
  return error instanceof TypeError && error.message === "fetch failed";
}
export async function repairScheduledJobs(db: Database) {
  const missing = await db.query<{ id: string; scheduled_at: Date }>(
    "SELECT id,scheduled_at FROM scheduled_posts WHERE status IN ('scheduled','preparing','buffer_pending')",
  );
  for (const row of missing)
    await enqueue(
      db,
      "publish",
      { scheduledId: row.id },
      `publish:${row.id}`,
      new Date(new Date(row.scheduled_at).getTime() - 5 * 60000),
    );
  // Crash after a successful response was saved, but before the publication row was recorded.
  const recorded = await db.query<{
    scheduled_id: string;
    draft_id: string;
    remote_id: string;
  }>(`SELECT a.scheduled_id,s.draft_id,a.remote_id FROM publish_attempts a JOIN scheduled_posts s ON s.id=a.scheduled_id
    LEFT JOIN published_media m ON m.scheduled_id=s.id WHERE a.state='published' AND a.remote_id IS NOT NULL AND m.id IS NULL`);
  for (const row of recorded)
    await recordPublication(db, row.scheduled_id, row.draft_id, row.remote_id);
  await ensureMetricJobs(db);
  await ensureRecurringJobs(db);
}
export async function runOne(db: Database, types?: string[], jobId?: string) {
  if (await paused(db)) return false;
  const job = await claim(db, types, 120, jobId);
  if (!job) return false;
  let lostLease = false;
  const assertLease = async () => {
    if (lostLease || !(await heartbeat(db, job)))
      throw new Error("Worker lease lost; operation stopped");
  };
  const timer = setInterval(() => {
    void heartbeat(db, job)
      .then((ok) => {
        if (!ok) lostLease = true;
      })
      .catch(() => {
        lostLease = true;
      });
  }, 20000);
  try {
    if (job.type === "automatic") await prepareAutomatic(db, job, assertLease);
    else if (job.type === "publish")
      await publishScheduled(db, String(job.payload.scheduledId), assertLease);
    else if (job.type === "produce") {
      const [idea] = await db.query<{ format: string }>(
        "SELECT format FROM ideas WHERE id=$1",
        [String(job.payload.ideaId)],
      );
      if (idea?.format === "reel")
        await produceReel(
          db,
          String(job.payload.ideaId),
          String(job.payload.accountId),
          assertLease,
        );
      else
        await produceImages(
          db,
          String(job.payload.ideaId),
          String(job.payload.accountId),
          assertLease,
        );
      const [draft] = await db.query<{ id: string }>(
        "SELECT id FROM drafts WHERE idea_id=$1",
        [String(job.payload.ideaId)],
      );
      if (draft)
        await enqueue(
          db,
          "notify",
          { draftId: draft.id },
          `notify:${draft.id}`,
        );
      if (draft) await maybeAutopublish(db, draft.id);
    } else if (job.type === "notify")
      await notifyReview(db, String(job.payload.draftId));
    else if (job.type === "metrics")
      await collectMetrics(
        db,
        String(job.payload.mediaId),
        String(job.payload.checkpoint) as Checkpoint,
      );
    else if (job.type === "weekly_report") await weeklyReport(db);
    else if (job.type === "daily_plan") await planDaily(db);
    else throw new Error("Unknown job type");
    await complete(db, job);
  } catch (error) {
    if (
      error instanceof FreeProviderWait &&
      Number(job.payload.freeProviderWaits ?? 0) >= 4
    )
      await fail(
        db,
        job,
        false,
        "Free AI providers are still unavailable after four saved retries. Your research and completed scenes are preserved. Continue later after provider capacity resets; paid fallback remains disabled.",
      );
    else if (error instanceof Deferred)
      await db.query(
        "UPDATE jobs SET status='queued',attempts=greatest(0,attempts-1),lease_token=NULL,lease_until=NULL,due_at=$3,payload=payload||$4::jsonb WHERE id=$1 AND lease_token=$2 AND lease_until>now()",
        [
          job.id,
          job.lease_token,
          error.retryAt ?? new Date(Date.now() + 30000),
          JSON.stringify({
            freeProviderWaits:
              error instanceof FreeProviderWait
                ? Number(job.payload.freeProviderWaits ?? 0) + 1
                : 0,
          }),
        ],
      );
    else {
      // Publish keeps the stricter rule: an ambiguous network failure must reconcile, not resend.
      const retryable =
        error instanceof InstagramError
          ? error.retryable
          : job.type !== "publish" && transientError(error);
      const terminal = await fail(
        db,
        job,
        retryable,
        error instanceof Error ? error.message : "Job failed",
      );
      if (terminal && job.type === "produce")
        await db.query(
          "UPDATE ideas SET state='production_failed' WHERE id=$1 AND state='producing'",
          [String(job.payload.ideaId)],
        );
      if (terminal && job.type === "publish")
        await db.query(
          `WITH stopped AS (UPDATE scheduled_posts SET status='failed' WHERE id=$1 AND status NOT IN ('published','simulated','needs_reconciliation','canceled','missed') RETURNING draft_id)
        UPDATE drafts SET state='failed' WHERE id IN(SELECT draft_id FROM stopped)`,
          [String(job.payload.scheduledId)],
        );
    }
  } finally {
    clearInterval(timer);
  }
  return true;
}
export async function runDueJobs(limit = 5) {
  const db = await database();
  await repairScheduledJobs(db);
  let count = 0;
  while (count < limit && (await runOne(db))) count++;
  return count;
}
