"use server";
import { requireOwner } from "@/lib/auth/session";
import { database } from "@/lib/db";
import {
  reconcileKnownPublication,
  retryFailedJob,
} from "@/lib/operations/recovery";
import { reconcileBufferPost } from "@/lib/buffer/publish";
import { settle } from "@/lib/costs/ledger";
import { revalidatePath } from "next/cache";
export async function reconcilePublication(form: FormData) {
  await requireOwner();
  if (form.get("confirmed") !== "on")
    throw new Error("Confirm that this is the actual published post");
  await reconcileKnownPublication(
    await database(),
    String(form.get("id")),
    String(form.get("remote")),
  );
  revalidatePath("/operations");
  revalidatePath("/calendar");
}
export async function retryJob(form: FormData) {
  await requireOwner();
  await retryFailedJob(await database(), String(form.get("id")));
  revalidatePath("/operations");
}
export async function reconcileCost(form: FormData) {
  await requireOwner();
  if (form.get("confirmed") !== "on")
    throw new Error("Verify provider billing before settling this reservation");
  const dollars = Number(form.get("dollars"));
  if (!Number.isFinite(dollars) || dollars < 0 || dollars > 10000)
    throw new Error("Invalid billed amount");
  await settle(
    await database(),
    String(form.get("id")),
    Math.ceil(dollars * 100),
  );
  revalidatePath("/operations");
  revalidatePath("/analytics");
}

export async function reconcileBuffer(form: FormData) {
  await requireOwner();
  if (form.get("confirmed") !== "on")
    throw new Error("Review the channel, caption and media in Buffer first");
  await reconcileBufferPost(
    await database(),
    String(form.get("id")),
    String(form.get("remote")),
  );
  revalidatePath("/operations");
  revalidatePath("/calendar");
}
