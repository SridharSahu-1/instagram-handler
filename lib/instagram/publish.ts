import { randomUUID } from "node:crypto";
import type { Database } from "../db";
import { env } from "../env";
import { accountToken } from "./accounts";
import { graph, metaRequest, InstagramError } from "./client";
import { deliveryUrl } from "../media/store";
import type { Draft } from "../content/drafts";
import { paused } from "../content/drafts";
import { Deferred } from "../jobs/deferred";
export { Deferred } from "../jobs/deferred";
import { publishViaBuffer } from "../buffer/publish";
type Attempt = {
  id: string;
  state: string;
  container_ids: string[];
  remote_id: string | null;
};
type Scheduled = {
  id: string;
  status: string;
  revision: number;
  revision_hash: string;
  scheduled_at: Date;
  allowed_lateness_seconds: number;
};
async function post<T>(
  path: string,
  token: string,
  body: Record<string, unknown>,
) {
  return metaRequest<T>(
    `https://graph.instagram.com/${env().META_API_VERSION}/${path}`,
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(body),
    },
  );
}
export async function publishScheduled(
  db: Database,
  scheduledId: string,
  assertLease: () => Promise<void>,
) {
  const [schedule] = await db.query<Scheduled & { draft_id: string }>(
    "SELECT * FROM scheduled_posts WHERE id=$1",
    [scheduledId],
  );
  if (
    !schedule ||
    [
      "canceled",
      "published",
      "simulated",
      "missed",
      "needs_reconciliation",
      "failed",
    ].includes(schedule.status)
  )
    return;
  if (new Date(schedule.scheduled_at).getTime() > Date.now() + 5 * 60000)
    throw new Deferred(
      "Waiting for the preparation window",
      new Date(new Date(schedule.scheduled_at).getTime() - 5 * 60000),
    );
  if (await paused(db)) throw new Deferred("Publishing is paused");
  const [draft] = await db.query<Draft>("SELECT * FROM drafts WHERE id=$1", [
    schedule.draft_id,
  ]);
  const [approval] = await db.query(
    "SELECT 1 FROM approvals WHERE draft_id=$1 AND revision=$2 AND revision_hash=$3",
    [schedule.draft_id, schedule.revision, schedule.revision_hash],
  );
  if (
    !draft ||
    !approval ||
    draft.revision !== schedule.revision ||
    draft.revision_hash !== schedule.revision_hash
  ) {
    await db.query("UPDATE scheduled_posts SET status='canceled' WHERE id=$1", [
      scheduledId,
    ]);
    return;
  }
  const [account] = await db.query<{
    id: string;
    mode: string;
    state: string;
    provider: string;
  }>("SELECT id,mode,state,provider FROM accounts WHERE id=$1", [
    draft.account_id,
  ]);
  if (!account || account.state !== "connected")
    throw new Error("Connect the selected Instagram account before publishing");
  if (account.provider === "buffer")
    return publishViaBuffer(db, schedule, draft, assertLease);
  const [existing] = await db.query<Attempt>(
    "SELECT * FROM publish_attempts WHERE scheduled_id=$1",
    [scheduledId],
  );
  if (existing?.state === "publishing") {
    // The last worker may have reached Meta. Never issue another publish request here.
    await db.query(
      "UPDATE scheduled_posts SET status='needs_reconciliation' WHERE id=$1",
      [scheduledId],
    );
    await db.query(
      "UPDATE drafts SET state='needs_reconciliation' WHERE id=$1",
      [draft.id],
    );
    return;
  }
  if (
    Date.now() - new Date(schedule.scheduled_at).getTime() >
    schedule.allowed_lateness_seconds * 1000
  ) {
    await db.query("UPDATE scheduled_posts SET status='missed' WHERE id=$1", [
      scheduledId,
    ]);
    await db.query("UPDATE drafts SET state='missed' WHERE id=$1", [draft.id]);
    return;
  }
  if (
    (account.mode === "mock" || env().DRY_RUN === "1") &&
    new Date(schedule.scheduled_at).getTime() > Date.now()
  )
    throw new Deferred(
      "Waiting for the simulation slot",
      new Date(schedule.scheduled_at),
    );
  await assertLease();
  const acquired = await db.query(
    `WITH locked AS (
    UPDATE drafts d SET state='preparing',updated_at=now() FROM scheduled_posts s
    WHERE s.id=$1 AND d.id=s.draft_id AND d.revision=s.revision AND d.revision_hash=s.revision_hash
      AND d.state IN ('scheduled','preparing') AND s.status IN ('scheduled','preparing')
      AND EXISTS(SELECT 1 FROM approvals a WHERE a.draft_id=d.id AND a.revision=d.revision AND a.revision_hash=d.revision_hash)
    RETURNING d.id)
    UPDATE scheduled_posts SET status='preparing',updated_at=now() WHERE id=$1 AND status IN ('scheduled','preparing') AND EXISTS(SELECT 1 FROM locked) RETURNING id`,
    [scheduledId],
  );
  if (!acquired.length) return;
  if (account.mode === "mock" || env().DRY_RUN === "1") {
    // Dry runs are recorded as simulations, never as public Instagram posts.
    await db.query(
      `WITH finished AS (UPDATE scheduled_posts SET status='simulated' WHERE id=$1 AND status IN ('scheduled','preparing') RETURNING *),
      updated AS (UPDATE drafts SET state='simulated' WHERE id=(SELECT draft_id FROM finished))
      INSERT INTO published_media(id,scheduled_id,draft_id,simulated) SELECT $2,id,draft_id,true FROM finished ON CONFLICT DO NOTHING`,
      [scheduledId, randomUUID()],
    );
    return;
  }
  const url = new URL(env().APP_URL);
  if (
    url.protocol !== "https:" ||
    ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname)
  )
    throw new Error("Instagram needs a public HTTPS media delivery URL");
  const token = await accountToken(account.id);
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
      "Fixture content cannot be published to a live Instagram account; regenerate with live sources and providers",
    );
  await graph(`${account.id}/content_publishing_limit`, token, {
    fields: "quota_usage,config",
  });
  const [attempt] = await db.query<Attempt>(
    `INSERT INTO publish_attempts(id,scheduled_id,state) VALUES($1,$2,'preparing')
    ON CONFLICT(scheduled_id) DO UPDATE SET updated_at=now() RETURNING *`,
    [randomUUID(), scheduledId],
  );
  if (!["preparing", "ready"].includes(attempt.state))
    throw new Error(
      "Publication requires reconciliation before another attempt",
    );
  await db.query("UPDATE scheduled_posts SET status='preparing' WHERE id=$1", [
    scheduledId,
  ]);
  await db.query(
    "UPDATE drafts SET state='preparing' WHERE id=$1 AND revision=$2",
    [draft.id, draft.revision],
  );
  const containers = [...attempt.container_ids];
  try {
    for (let i = containers.length; i < draft.manifest.length; i++) {
      await assertLease();
      const body: Record<string, unknown> =
        draft.format === "reel"
          ? {
              media_type: "REELS",
              video_url: deliveryUrl(draft.manifest[i]),
              caption: draft.caption,
            }
          : { image_url: deliveryUrl(draft.manifest[i]) };
      if (draft.format === "carousel") body.is_carousel_item = true;
      else body.caption = draft.caption;
      if (draft.format !== "carousel" && draft.brief.generatedMedia === true)
        body.is_ai_generated = true;
      if (draft.format === "image") body.alt_text = draft.topic.slice(0, 200);
      if (draft.format === "reel" && typeof draft.brief.coverId === "string")
        body.cover_url = deliveryUrl(draft.brief.coverId);
      const child = await post<{ id: string }>(
        `${account.id}/media`,
        token,
        body,
      );
      if (!child.id) throw new Error("Instagram did not return a container ID");
      containers.push(child.id);
      await db.query(
        "UPDATE publish_attempts SET container_ids=$2::jsonb WHERE id=$1",
        [attempt.id, JSON.stringify(containers)],
      );
    }
    let parent = containers.at(-1)!;
    if (draft.format === "carousel") {
      const [saved] = await db.query<{ remote_id: string | null }>(
        "SELECT remote_id FROM publish_attempts WHERE id=$1",
        [attempt.id],
      );
      if (saved.remote_id) parent = saved.remote_id;
      else {
        await assertLease();
        parent = (
          await post<{ id: string }>(`${account.id}/media`, token, {
            media_type: "CAROUSEL",
            children: containers,
            caption: draft.caption,
            ...(draft.brief.generatedMedia === true
              ? { is_ai_generated: true }
              : {}),
          })
        ).id;
        await db.query("UPDATE publish_attempts SET remote_id=$2 WHERE id=$1", [
          attempt.id,
          parent,
        ]);
      }
    }
    for (const container of [
      ...containers,
      ...(draft.format === "carousel" ? [parent] : []),
    ]) {
      const status = await graph<{ status_code: string }>(container, token, {
        fields: "status_code",
      });
      if (status.status_code === "IN_PROGRESS")
        throw new Deferred("Instagram is processing media");
      if (status.status_code !== "FINISHED")
        throw new Error("Instagram container is not eligible for publication");
    }
    await assertLease();
    if (await paused(db))
      throw new Deferred("Publishing paused before the outbound request");
    if (new Date(schedule.scheduled_at).getTime() > Date.now())
      throw new Deferred(
        "Media prepared; waiting for the publishing slot",
        new Date(schedule.scheduled_at),
      );
    // Persist intent before the external mutation, so interruption cannot lead to a blind retry.
    const intent = await db.query(
      `UPDATE publish_attempts SET state='publishing',updated_at=now() WHERE id=$1 AND state IN ('preparing','ready')
        AND EXISTS(SELECT 1 FROM scheduled_posts s WHERE s.id=publish_attempts.scheduled_id AND s.status='preparing') RETURNING id`,
      [attempt.id],
    );
    if (!intent.length) throw new Error("Publication already in progress");
    await db.query("UPDATE drafts SET state='publishing' WHERE id=$1", [
      draft.id,
    ]);
    await db.query(
      "UPDATE scheduled_posts SET status='publishing' WHERE id=$1",
      [scheduledId],
    );
    const published = await post<{ id: string }>(
      `${account.id}/media_publish`,
      token,
      { creation_id: parent },
    );
    if (!published.id) throw new Error("Publication response was ambiguous");
    await db.query(
      "UPDATE publish_attempts SET state='published',remote_id=$2 WHERE id=$1",
      [attempt.id, published.id],
    );
    await recordPublication(db, scheduledId, draft.id, published.id);
  } catch (error) {
    const [current] = await db.query<Attempt>(
      "SELECT * FROM publish_attempts WHERE id=$1",
      [attempt.id],
    );
    if (current.state === "publishing") {
      await db.query(
        "UPDATE scheduled_posts SET status='needs_reconciliation' WHERE id=$1",
        [scheduledId],
      );
      await db.query(
        "UPDATE drafts SET state='needs_reconciliation' WHERE id=$1",
        [draft.id],
      );
      throw new Error(
        "Publish response uncertain. Inspect the account/container before resolving this attempt.",
      );
    }
    if (
      error instanceof Deferred ||
      (error instanceof InstagramError && error.retryable)
    )
      throw error;
    await db.query(
      "UPDATE publish_attempts SET state='failed',error='Media preparation failed' WHERE id=$1",
      [attempt.id],
    );
    throw error;
  }
}
export async function recordPublication(
  db: Database,
  scheduleId: string,
  draftId: string,
  remoteId: string,
) {
  await db.query(
    `WITH saved AS (INSERT INTO published_media(id,scheduled_id,draft_id,remote_id) VALUES($1,$2,$3,$4)
    ON CONFLICT(scheduled_id) DO UPDATE SET remote_id=excluded.remote_id RETURNING id),
    scheduled AS (UPDATE scheduled_posts SET status='published' WHERE id=$2)
    UPDATE drafts SET state='published' WHERE id=$3`,
    [randomUUID(), scheduleId, draftId, remoteId],
  );
}
