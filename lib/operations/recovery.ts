import type { Database } from "../db";
import { accountToken } from "../instagram/accounts";
import { graph } from "../instagram/client";
import { recordPublication } from "../instagram/publish";
export async function reconcileKnownPublication(
  db: Database,
  scheduledId: string,
  remoteId: string,
) {
  if (!/^\d+$/.test(remoteId))
    throw new Error(
      "Enter the numeric Instagram media ID verified on your account",
    );
  const [row] = await db.query<{
    draft_id: string;
    account_id: string;
    state: string;
    status: string;
  }>(
    "SELECT s.draft_id,d.account_id,s.status,a.state FROM scheduled_posts s JOIN drafts d ON d.id=s.draft_id JOIN publish_attempts a ON a.scheduled_id=s.id WHERE s.id=$1",
    [scheduledId],
  );
  if (!row || row.status !== "needs_reconciliation")
    throw new Error("This publication does not need reconciliation");
  const token = await accountToken(row.account_id);
  // Verify ownership using the connected account's media list. If older than this page, escalate to manual investigation.
  const response = await graph<{ data: { id: string; permalink?: string }[] }>(
    `${row.account_id}/media`,
    token,
    { fields: "id,permalink", limit: "100" },
  );
  const media = response.data?.find((m) => m.id === remoteId);
  if (!media)
    throw new Error(
      "Media ID not present in this account's recent media; investigate manually",
    );
  await db.transaction(async (tx) => {
    await tx.query(
      "UPDATE publish_attempts SET state='published',remote_id=$2 WHERE scheduled_id=$1",
      [scheduledId, remoteId],
    );
    await recordPublication(tx, scheduledId, row.draft_id, remoteId);
    await tx.query(
      "UPDATE published_media SET permalink=$2 WHERE scheduled_id=$1",
      [scheduledId, media.permalink ?? null],
    );
    await tx.query(
      "INSERT INTO audit_logs(action,detail) VALUES('owner_reconciled_publication',$1::jsonb)",
      [JSON.stringify({ scheduledId, remoteId })],
    );
  });
}
export async function retryFailedJob(db: Database, id: string) {
  const [job] = await db.query<{
    type: string;
    payload: { scheduledId?: string };
  }>("SELECT type,payload FROM jobs WHERE id=$1 AND status='failed'", [id]);
  if (!job) throw new Error("Failed job not found");
  if (job.type === "publish") {
    const submitted = await db.query(
      "SELECT scheduled_id FROM buffer_submissions WHERE scheduled_id=$1",
      [job.payload.scheduledId],
    );
    if (submitted.length)
      throw new Error(
        "Inspect Buffer and reconcile the existing submission; blind retries are disabled",
      );
    const attempts = await db.query(
      "SELECT id FROM publish_attempts WHERE scheduled_id=$1 AND state IN ('publishing','published')",
      [job.payload.scheduledId],
    );
    if (attempts.length)
      throw new Error("Reconcile the publication before retrying");
  }
  if (job.type === "produce" || job.type === "daily_plan")
    throw new Error(
      "Investigate cached outputs and provider reservations before starting new production; blind paid retries are disabled",
    );
  await db.query(
    "UPDATE jobs SET status='queued',attempts=0,due_at=now(),error=NULL,lease_token=NULL,lease_until=NULL WHERE id=$1 AND status='failed'",
    [id],
  );
}
