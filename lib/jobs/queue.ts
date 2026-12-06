import { randomUUID } from "node:crypto";
import type { Database } from "../db";
export type Job = {
  id: string;
  type: string;
  payload: Record<string, unknown>;
  lease_token: string;
  attempts: number;
  max_attempts: number;
};
export async function enqueue(
  db: Database,
  type: string,
  payload: Record<string, unknown>,
  dedupe: string,
  due = new Date(),
) {
  const [row] = await db.query<{ id: string }>(
    `INSERT INTO jobs(id,type,payload,dedupe_key,due_at) VALUES ($1,$2,$3::jsonb,$4,$5)
    ON CONFLICT(dedupe_key) DO UPDATE SET dedupe_key=excluded.dedupe_key RETURNING id`,
    [randomUUID(), type, JSON.stringify(payload), dedupe, due],
  );
  return row.id;
}
export async function claim(
  db: Database,
  types?: string[],
  leaseSeconds = 120,
  jobId?: string,
): Promise<Job | undefined> {
  const token = randomUUID();
  // Each claim is a single atomic statement; the lease token fences stale workers.
  const [job] = await db.query<Job>(
    `UPDATE jobs SET status='running',lease_token=$1,lease_until=now()+($2*interval '1 second'),attempts=attempts+1,updated_at=now()
    WHERE id=(SELECT id FROM jobs WHERE due_at<=now() AND attempts<max_attempts
      AND (status='queued' OR (status='running' AND lease_until<now())) AND ($3::text[] IS NULL OR type=ANY($3::text[]))
      AND ($4::text IS NULL OR id=$4)
      ORDER BY due_at,created_at FOR UPDATE SKIP LOCKED LIMIT 1) RETURNING *`,
    [token, leaseSeconds, types ?? null, jobId ?? null],
  );
  // Exhausted crashed jobs should not remain displayed as running forever.
  await db.query(
    "UPDATE jobs SET status='failed',error='Retry limit reached after worker interruption',updated_at=now() WHERE status='running' AND lease_until<now() AND attempts>=max_attempts",
  );
  return job;
}
export async function heartbeat(db: Database, job: Job, seconds = 120) {
  const rows = await db.query(
    "UPDATE jobs SET lease_until=now()+($3*interval '1 second'),updated_at=now() WHERE id=$1 AND lease_token=$2 AND status='running' AND lease_until>now() RETURNING id",
    [job.id, job.lease_token, seconds],
  );
  return rows.length === 1;
}
export async function complete(db: Database, job: Job) {
  return (
    (
      await db.query(
        "UPDATE jobs SET status='completed',lease_token=NULL,lease_until=NULL,updated_at=now() WHERE id=$1 AND lease_token=$2 AND status='running' AND lease_until>now() RETURNING id",
        [job.id, job.lease_token],
      )
    ).length === 1
  );
}
export async function fail(
  db: Database,
  job: Job,
  retryable: boolean,
  message: string,
) {
  const retry = retryable && job.attempts < job.max_attempts;
  const rows = await db.query(
    `UPDATE jobs SET status=$3,error=$4,lease_token=NULL,lease_until=NULL,due_at=now()+($5*interval '1 second'),updated_at=now()
    WHERE id=$1 AND lease_token=$2 AND status='running' AND lease_until>now() RETURNING id`,
    [
      job.id,
      job.lease_token,
      retry ? "queued" : "failed",
      message,
      Math.min(3600, 30 * 2 ** job.attempts),
    ],
  );
  return !retry && rows.length === 1;
}
