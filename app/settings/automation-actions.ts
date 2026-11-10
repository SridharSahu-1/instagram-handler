"use server";
import { requireOwner } from "@/lib/auth/session";
import { database } from "@/lib/db";
import { saveAutomation, collectCandidates } from "@/lib/learning/automation";
import { revalidatePath } from "next/cache";
export async function configureAutomation(form: FormData) {
  await requireOwner();
  await saveAutomation(await database(), {
    dailyGeneration: form.get("daily") === "on",
    autoPublish: form.get("auto") === "on",
    accountId: String(form.get("account")),
    formats: form.getAll("formats").map(String),
  });
  revalidatePath("/settings");
}
export async function refreshCandidates() {
  await requireOwner();
  await collectCandidates(await database());
  revalidatePath("/ideas");
}
