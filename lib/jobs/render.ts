import type { Database } from "../db";
import { runOne } from "./runner";
import { paused } from "../content/drafts";
import { initializeMediaRuntime, withRenderDeadline } from "../media/runtime";

export async function renderQueuedIdea(db: Database, ideaId: string) {
  const [job] = await db.query<{ id: string }>(
    "SELECT id FROM jobs WHERE type='produce' AND payload->>'ideaId'=$1",
    [ideaId],
  );
  if (!job) return { status: "missing" as const };
  if (await paused(db)) return { status: "paused" as const };
  initializeMediaRuntime();
  // A specific production job only: never drain publication, planning or notification jobs.
  await withRenderDeadline(270000, () => runOne(db, ["produce"], job.id));
  const [result] = await db.query<{
    status: string;
    error: string | null;
    due_at: Date;
    lease_until: Date | null;
  }>("SELECT status,error,due_at,lease_until FROM jobs WHERE id=$1", [job.id]);
  const [idea] = await db.query<{ brief: { draftId?: string } }>(
    "SELECT brief FROM ideas WHERE id=$1",
    [ideaId],
  );
  return {
    status: result.status,
    error: result.status === "failed" ? result.error : null,
    retryAt: result.status === "running" ? result.lease_until : result.due_at,
    draftId: idea?.brief.draftId,
  };
}
