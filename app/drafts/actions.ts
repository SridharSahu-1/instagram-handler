"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireOwner } from "@/lib/auth/session";
import { database } from "@/lib/db";
import {
  createDraft,
  editCaption,
  approveAndSchedule,
  setPaused,
  type Draft,
} from "@/lib/content/drafts";
import { storeAsset } from "@/lib/media/store";
import { runDueJobs } from "@/lib/jobs/runner";
import { env } from "@/lib/env";
export async function uploadDraft(form: FormData) {
  await requireOwner();
  const db = await database();
  const format = String(form.get("format"));
  if (!["image", "carousel", "reel"].includes(format))
    throw new Error("Choose a supported format");
  const files = form
    .getAll("media")
    .filter((f): f is File => f instanceof File && f.size > 0);
  const assets = [];
  for (const file of files)
    assets.push(
      await storeAsset(db, Buffer.from(await file.arrayBuffer()), file.type),
    );
  const id = await createDraft(db, {
    topic: String(form.get("topic")),
    format: format as Draft["format"],
    accountId: String(form.get("account")),
    caption: String(form.get("caption")),
    assets,
  });
  revalidatePath("/drafts");
  redirect(`/drafts/${id}`);
}
export async function saveCaption(form: FormData) {
  await requireOwner();
  await editCaption(
    await database(),
    String(form.get("id")),
    Number(form.get("revision")),
    String(form.get("caption")),
  );
  revalidatePath("/drafts");
  revalidatePath(`/drafts/${form.get("id")}`);
}
export async function scheduleDraft(form: FormData) {
  await requireOwner();
  const when = String(form.get("when"));
  const at = when ? new Date(`${when}Z`) : new Date();
  await approveAndSchedule(
    await database(),
    String(form.get("id")),
    Number(form.get("revision")),
    String(form.get("hash")),
    at,
  );
  revalidatePath("/drafts");
  revalidatePath("/calendar");
  revalidatePath(`/drafts/${form.get("id")}`);
}
export async function togglePause(form: FormData) {
  await requireOwner();
  await setPaused(await database(), form.get("pause") === "1");
  revalidatePath("/calendar");
}
export async function tickWorker() {
  await requireOwner();
  if (env().NODE_ENV === "production")
    throw new Error("Use the production worker");
  await runDueJobs();
  revalidatePath("/calendar");
  revalidatePath("/drafts");
}
export async function cancelScheduled(form: FormData) {
  await requireOwner();
  await (
    await database()
  ).query(
    `WITH stopped AS (UPDATE scheduled_posts s SET status='canceled' WHERE s.id=$1 AND status IN ('scheduled','preparing')
      AND NOT EXISTS(SELECT 1 FROM buffer_submissions b WHERE b.scheduled_id=s.id)
      AND NOT EXISTS(SELECT 1 FROM publish_attempts a WHERE a.scheduled_id=s.id AND a.state='publishing') RETURNING draft_id)
    UPDATE drafts SET state='canceled' WHERE id IN(SELECT draft_id FROM stopped)`,
    [String(form.get("id"))],
  );
  revalidatePath("/calendar");
  revalidatePath("/drafts");
}
