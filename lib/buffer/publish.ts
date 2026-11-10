import { randomUUID } from "node:crypto";
import type { Database } from "../db";
import { env } from "../env";
import { paused, type Draft } from "../content/drafts";
import { Deferred } from "../jobs/deferred";
import { deliveryUrl, getAsset } from "../media/store";
import {
  BufferError,
  createBufferPost,
  getBufferChannel,
  getBufferPost,
  type BufferPost,
} from "./client";

type Schedule = {
  id: string;
  scheduled_at: Date;
  allowed_lateness_seconds: number;
};
type Submission = {
  state: string;
  post_id: string | null;
  channel_id: string;
  revision_hash: string;
};
const later = () =>
  new Deferred(
    "Waiting for Buffer delivery confirmation",
    new Date(Date.now() + 60000),
  );

export function bufferPostInput(draft: Draft, channelId: string) {
  const base = new URL(env().APP_URL);
  if (
    base.protocol !== "https:" ||
    ["localhost", "127.0.0.1", "[::1]"].includes(base.hostname)
  )
    throw new Error("Buffer requires stable public HTTPS media URLs");
  return {
    channelId,
    text: draft.caption,
    mode: "shareNow",
    schedulingType: "automatic",
    needsApproval: false,
    saveToDraft: false,
    aiAssisted: draft.brief.generatedMedia === true,
    metadata: {
      instagram: {
        type: draft.format === "reel" ? "reel" : "post",
        shouldShareToFeed: true,
        isAiGenerated: draft.brief.generatedMedia === true,
      },
    },
    assets: draft.manifest.map((id) =>
      draft.format === "reel"
        ? { video: { url: deliveryUrl(id) } }
        : { image: { url: deliveryUrl(id) } },
    ),
  };
}
async function markUncertain(db: Database, id: string) {
  await db.transaction(async (tx) => {
    await tx.query(
      "UPDATE buffer_submissions SET state='unknown',updated_at=now() WHERE scheduled_id=$1",
      [id],
    );
    await tx.query(
      "UPDATE scheduled_posts SET status='needs_reconciliation',updated_at=now() WHERE id=$1",
      [id],
    );
    await tx.query(
      "UPDATE drafts SET state='needs_reconciliation' WHERE id=(SELECT draft_id FROM scheduled_posts WHERE id=$1)",
      [id],
    );
  });
}
async function applyResult(
  db: Database,
  scheduleId: string,
  draft: Draft,
  submission: Submission,
  post: BufferPost,
) {
  if (
    post.channelId !== submission.channel_id ||
    post.text !== draft.caption ||
    submission.revision_hash !== draft.revision_hash
  ) {
    await markUncertain(db, scheduleId);
    throw new Error(
      "Buffer post no longer matches the approved account and caption; inspect it in Buffer",
    );
  }
  if (post.status === "sent") {
    const sentAt = post.sentAt && new Date(post.sentAt);
    if (!sentAt || !Number.isFinite(sentAt.getTime())) {
      await markUncertain(db, scheduleId);
      throw new Error(
        "Buffer did not return a valid publication time; reconcile in Operations",
      );
    }
    // Buffer IDs stay in a separate namespace and never enter Meta's insights API.
    await db.transaction(async (tx) => {
      await tx.query(
        "UPDATE buffer_submissions SET state='sent',updated_at=now() WHERE scheduled_id=$1",
        [scheduleId],
      );
      await tx.query(
        `INSERT INTO published_media(id,scheduled_id,draft_id,remote_id,provider,permalink,published_at)
        VALUES($1,$2,$3,$4,'buffer',$5,$6) ON CONFLICT(scheduled_id) DO NOTHING`,
        [
          randomUUID(),
          scheduleId,
          draft.id,
          post.id,
          safePermalink(post.externalLink),
          sentAt,
        ],
      );
      await tx.query(
        "UPDATE scheduled_posts SET status='published',updated_at=now() WHERE id=$1",
        [scheduleId],
      );
      await tx.query("UPDATE drafts SET state='published' WHERE id=$1", [
        draft.id,
      ]);
    });
    return;
  }
  if (["draft", "needs_approval", "error"].includes(post.status)) {
    await db.query(
      "UPDATE buffer_submissions SET state='failed',updated_at=now() WHERE scheduled_id=$1",
      [scheduleId],
    );
    throw new Error(
      "Buffer has not published this post. Inspect its status in Buffer; automatic resubmission is disabled.",
    );
  }
  throw later();
}
function safePermalink(value: string | null) {
  try {
    const u = new URL(value ?? "");
    return u.protocol === "https:" &&
      ["instagram.com", "www.instagram.com"].includes(u.hostname)
      ? u.href
      : null;
  } catch {
    return null;
  }
}

export async function publishViaBuffer(
  db: Database,
  schedule: Schedule,
  draft: Draft,
  assertLease: () => Promise<void>,
) {
  const [existing] = await db.query<Submission>(
    "SELECT * FROM buffer_submissions WHERE scheduled_id=$1",
    [schedule.id],
  );
  if (existing) {
    if (existing.state === "sent") return;
    if (existing.state === "accepted" && existing.post_id) {
      await assertLease();
      try {
        return await applyResult(
          db,
          schedule.id,
          draft,
          existing,
          await getBufferPost(existing.post_id),
        );
      } catch (error) {
        if (error instanceof BufferError) throw later(); // Read failures cannot cause a second create.
        throw error;
      }
    }
    if (["submitting", "unknown"].includes(existing.state)) {
      await markUncertain(db, schedule.id);
      return;
    }
    throw new Error("Inspect the existing Buffer submission before retrying");
  }
  const at = new Date(schedule.scheduled_at).getTime();
  if (at > Date.now())
    throw new Deferred(
      "Waiting for the approved Buffer publishing time",
      new Date(at),
    );
  if (Date.now() - at > schedule.allowed_lateness_seconds * 1000) {
    await db.query("UPDATE scheduled_posts SET status='missed' WHERE id=$1", [
      schedule.id,
    ]);
    await db.query("UPDATE drafts SET state='missed' WHERE id=$1", [draft.id]);
    return;
  }
  if (env().DRY_RUN === "1") {
    await assertLease();
    if (await paused(db)) throw new Deferred("Publishing is paused");
    await db.transaction(async (tx) => {
      const changed = await tx.query(
        "UPDATE scheduled_posts SET status='simulated' WHERE id=$1 AND status IN ('scheduled','preparing') RETURNING id",
        [schedule.id],
      );
      if (!changed.length) return;
      await tx.query("UPDATE drafts SET state='simulated' WHERE id=$1", [
        draft.id,
      ]);
      await tx.query(
        "INSERT INTO published_media(id,scheduled_id,draft_id,simulated,provider) VALUES($1,$2,$3,true,'buffer') ON CONFLICT DO NOTHING",
        [randomUUID(), schedule.id, draft.id],
      );
    });
    return;
  }
  if (
    draft.brief.fixture === true ||
    draft.source_pack.some(
      (s) =>
        typeof s === "object" &&
        s !== null &&
        "fixture" in s &&
        s.fixture === true,
    )
  )
    throw new Error(
      "Fixture content cannot be published through Buffer; regenerate with live sources and providers",
    );
  const channelId = draft.account_id?.slice("buffer:".length);
  if (!draft.account_id?.startsWith("buffer:") || !channelId)
    throw new Error("Reconnect the Buffer channel");
  const channel = await getBufferChannel(channelId);
  if (channel.isQueuePaused)
    throw new Deferred(
      "The channel queue is paused in Buffer",
      new Date(Date.now() + 60000),
    );
  const input = bufferPostInput(draft, channelId);
  for (const id of draft.manifest) {
    const asset = await getAsset(db, id);
    if (
      asset.metadata.privateOriginal === true ||
      asset.mime !== (draft.format === "reel" ? "video/mp4" : "image/jpeg")
    )
      throw new Error("Buffer may receive only final, compatible export media");
  }
  await assertLease();
  if (await paused(db)) throw new Deferred("Publishing is paused");
  // Persist intent before the network call, fence cancellation/edits in the same transaction.
  const acquired = await db.transaction(async (tx) => {
    const locked = await tx.query(
      `UPDATE drafts d SET state='publishing' FROM scheduled_posts s
      WHERE s.id=$1 AND d.id=s.draft_id AND s.status IN ('scheduled','preparing')
      AND d.state IN ('scheduled','preparing') AND d.revision=s.revision AND d.revision_hash=s.revision_hash
      AND EXISTS(SELECT 1 FROM approvals a WHERE a.draft_id=d.id AND a.revision=d.revision AND a.revision_hash=d.revision_hash)
      RETURNING d.id`,
      [schedule.id],
    );
    if (!locked.length) return false;
    const row = await tx.query(
      `INSERT INTO buffer_submissions(scheduled_id,channel_id,state,revision_hash)
      VALUES($1,$2,'submitting',$3) ON CONFLICT DO NOTHING RETURNING scheduled_id`,
      [schedule.id, channelId, draft.revision_hash],
    );
    if (!row.length) return false;
    await tx.query(
      "UPDATE scheduled_posts SET status='publishing',updated_at=now() WHERE id=$1",
      [schedule.id],
    );
    return true;
  });
  if (!acquired) return;
  let post: BufferPost;
  try {
    await assertLease();
    post = await createBufferPost(input);
  } catch (error) {
    if (!(error instanceof BufferError) || error.uncertain)
      await markUncertain(db, schedule.id);
    else
      await db.query(
        "UPDATE buffer_submissions SET state='failed',updated_at=now() WHERE scheduled_id=$1",
        [schedule.id],
      );
    throw error;
  }
  await db.transaction(async (tx) => {
    await tx.query(
      "UPDATE buffer_submissions SET state='accepted',post_id=$2,updated_at=now() WHERE scheduled_id=$1",
      [schedule.id, post.id],
    );
    await tx.query(
      "UPDATE scheduled_posts SET status='buffer_pending',updated_at=now() WHERE id=$1",
      [schedule.id],
    );
    await tx.query("UPDATE drafts SET state='buffer_pending' WHERE id=$1", [
      draft.id,
    ]);
  });
  return applyResult(
    db,
    schedule.id,
    draft,
    {
      state: "accepted",
      post_id: post.id,
      channel_id: channelId,
      revision_hash: draft.revision_hash,
    },
    post,
  );
}

export async function reconcileBufferPost(
  db: Database,
  scheduleId: string,
  postId: string,
) {
  if (!postId || postId.length > 200)
    throw new Error("Enter the actual Buffer post ID");
  const [row] = await db.query<Submission & { draft_id: string }>(
    `SELECT b.*,s.draft_id FROM buffer_submissions b
    JOIN scheduled_posts s ON s.id=b.scheduled_id WHERE s.id=$1 AND s.status='needs_reconciliation' AND b.state='unknown'`,
    [scheduleId],
  );
  if (!row)
    throw new Error("This Buffer submission does not need reconciliation");
  const [draft] = await db.query<Draft>("SELECT * FROM drafts WHERE id=$1", [
    row.draft_id,
  ]);
  const post = await getBufferPost(postId);
  if (
    !draft ||
    post.channelId !== row.channel_id ||
    post.text !== draft.caption ||
    draft.revision_hash !== row.revision_hash
  )
    throw new Error(
      "Buffer post does not match the approved channel and caption",
    );
  await db.transaction(async (tx) => {
    await tx.query(
      "UPDATE buffer_submissions SET post_id=$2,state='accepted',updated_at=now() WHERE scheduled_id=$1",
      [scheduleId, post.id],
    );
    await tx.query(
      "UPDATE scheduled_posts SET status='buffer_pending' WHERE id=$1",
      [scheduleId],
    );
    await tx.query("UPDATE drafts SET state='buffer_pending' WHERE id=$1", [
      draft.id,
    ]);
    await tx.query(
      "UPDATE jobs SET status='queued',attempts=0,due_at=now(),lease_token=NULL,lease_until=NULL WHERE type='publish' AND payload->>'scheduledId'=$1 AND status IN ('failed','completed')",
      [scheduleId],
    );
    await tx.query(
      "INSERT INTO audit_logs(action,detail) VALUES('owner_reconciled_buffer',$1::jsonb)",
      [JSON.stringify({ scheduleId, postId })],
    );
  });
}
