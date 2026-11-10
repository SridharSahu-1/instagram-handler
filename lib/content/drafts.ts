import { createHash, randomUUID } from "node:crypto";
import type { Database } from "../db";
import { enqueue } from "../jobs/queue";
export type Draft = {
  id: string;
  topic: string;
  format: "image" | "carousel" | "reel";
  account_id: string | null;
  state: string;
  revision: number;
  caption: string;
  manifest: string[];
  revision_hash: string;
  brief: Record<string, unknown>;
  source_pack: unknown[];
};
export const revisionHash = (caption: string, manifest: string[]) =>
  createHash("sha256")
    .update(JSON.stringify({ caption, manifest }))
    .digest("hex");
export async function createDraft(
  db: Database,
  input: {
    topic: string;
    format: Draft["format"];
    accountId: string;
    caption: string;
    assets: string[];
  },
) {
  if (
    !input.topic.trim() ||
    input.topic.length > 200 ||
    input.caption.length > 2200
  )
    throw new Error("Topic or caption exceeds the allowed length");
  if (
    input.format === "carousel"
      ? input.assets.length < 2 || input.assets.length > 8
      : input.assets.length !== 1
  )
    throw new Error("Incorrect number of assets for this format");
  const assets = await db.query<{ id: string; mime: string }>(
    "SELECT id,mime FROM assets WHERE id=ANY($1::text[])",
    [input.assets],
  );
  if (
    assets.length !== input.assets.length ||
    assets.some(
      (a) => a.mime !== (input.format === "reel" ? "video/mp4" : "image/jpeg"),
    )
  )
    throw new Error("Missing or incompatible media");
  const id = randomUUID(),
    hash = revisionHash(input.caption, input.assets);
  await db.query(
    `WITH added AS (INSERT INTO drafts(id,topic,format,account_id,caption,manifest,revision_hash) VALUES($1,$2,$3,$4,$5,$6::jsonb,$7) RETURNING *)
    INSERT INTO content_revisions(draft_id,revision,hash,caption,manifest) SELECT id,revision,revision_hash,caption,manifest FROM added`,
    [
      id,
      input.topic,
      input.format,
      input.accountId,
      input.caption,
      JSON.stringify(input.assets),
      hash,
    ],
  );
  return id;
}
export async function editCaption(
  db: Database,
  id: string,
  expectedRevision: number,
  caption: string,
) {
  if (caption.length > 2200) throw new Error("Caption is too long");
  const [draft] = await db.query<Draft>("SELECT * FROM drafts WHERE id=$1", [
    id,
  ]);
  if (!draft) throw new Error("Draft not found");
  if (
    [
      "preparing",
      "publishing",
      "published",
      "simulated",
      "buffer_pending",
      "needs_reconciliation",
    ].includes(draft.state)
  )
    throw new Error("Publication already started; create a new draft instead");
  const rows = await db.query(
    `WITH edited AS (UPDATE drafts SET caption=$3,revision=revision+1,revision_hash=$4,state='final_review',updated_at=now()
    WHERE id=$1 AND revision=$2 AND state NOT IN ('preparing','publishing','published','simulated','buffer_pending','needs_reconciliation') RETURNING *)
    INSERT INTO content_revisions(draft_id,revision,hash,caption,manifest) SELECT id,revision,revision_hash,caption,manifest FROM edited RETURNING draft_id`,
    [id, expectedRevision, caption, revisionHash(caption, draft.manifest)],
  );
  if (!rows.length) throw new Error("Draft changed; reload before editing");
  await db.query(
    "UPDATE scheduled_posts SET status='canceled',updated_at=now() WHERE draft_id=$1 AND revision<=$2 AND status='scheduled'",
    [id, expectedRevision],
  );
}
export async function approveAndSchedule(
  db: Database,
  id: string,
  revision: number,
  hash: string,
  at: Date,
  actor = "owner",
) {
  if (!Number.isFinite(at.getTime()) || at.getTime() < Date.now() - 60000)
    throw new Error("Choose a current or future publishing time");
  const scheduleId = randomUUID();
  const rows = await db.query(
    `WITH approved AS (UPDATE drafts SET state='scheduled',updated_at=now() WHERE id=$1 AND revision=$2 AND revision_hash=$3 AND state='final_review' RETURNING *),
    saved AS (INSERT INTO approvals(draft_id,revision,revision_hash,actor) SELECT id,revision,revision_hash,$6 FROM approved ON CONFLICT DO NOTHING)
    INSERT INTO scheduled_posts(id,draft_id,revision,revision_hash,scheduled_at) SELECT $4,id,revision,revision_hash,$5 FROM approved RETURNING id`,
    [id, revision, hash, scheduleId, at, actor],
  );
  if (!rows.length) throw new Error("Approval is stale or draft is not ready");
  await enqueue(
    db,
    "publish",
    { scheduledId: scheduleId },
    `publish:${scheduleId}`,
    new Date(at.getTime() - 5 * 60000),
  );
  return scheduleId;
}
export async function paused(db: Database) {
  const [row] = await db.query<{ value: boolean }>(
    "SELECT value FROM settings WHERE key='paused'",
  );
  return row?.value === true;
}
export async function setPaused(db: Database, value: boolean) {
  await db.query(
    "INSERT INTO settings(key,value) VALUES('paused',$1::jsonb) ON CONFLICT(key) DO UPDATE SET value=excluded.value,updated_at=now()",
    [JSON.stringify(value)],
  );
}
