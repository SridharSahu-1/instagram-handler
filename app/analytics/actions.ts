"use server";
import { requireOwner } from "@/lib/auth/session";
import { database } from "@/lib/db";
import { weeklyReport } from "@/lib/learning/reporting";
import {
  collectMetrics,
  type Checkpoint,
  CHECKPOINTS,
} from "@/lib/instagram/insights";
import { revalidatePath } from "next/cache";
export async function makeReport() {
  await requireOwner();
  await weeklyReport(await database());
  revalidatePath("/analytics");
}
export async function backfillMetrics(form: FormData) {
  await requireOwner();
  const cp = String(form.get("checkpoint"));
  if (!(cp in CHECKPOINTS)) throw new Error("Choose a supported checkpoint");
  await collectMetrics(
    await database(),
    String(form.get("id")),
    cp as Checkpoint,
  );
  revalidatePath("/analytics");
}
