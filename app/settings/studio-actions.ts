"use server";
import { requireOwner } from "@/lib/auth/session";
import { database } from "@/lib/db";
import { getBrand, saveBrand } from "@/lib/content/brand";
import { revalidatePath } from "next/cache";
export async function saveStudio(form: FormData) {
  await requireOwner();
  const db = await database();
  const current = await getBrand(db);
  await saveBrand(db, {
    ...current,
    niche: form.get("niche"),
    audience: form.get("audience"),
    language: form.get("language"),
    captionLanguage: form.get("captionLanguage") ?? current?.captionLanguage,
    subtitleLanguage: form.get("subtitleLanguage") ?? current?.subtitleLanguage,
    timezone: form.get("timezone"),
    pillars: String(form.get("pillars"))
      .split("\n")
      .map((s) => s.trim())
      .filter(Boolean),
    tone: form.get("tone"),
    color: form.get("color"),
    narrator: current?.narrator ?? "neutral",
    facePreference: current?.facePreference ?? "faceless",
  });
  revalidatePath("/settings");
  revalidatePath("/ideas");
}
export async function saveBudget(form: FormData) {
  await requireOwner();
  const values = ["daily", "monthly", "post"].map((k) => Number(form.get(k)));
  if (
    values.some(
      (v) =>
        !Number.isFinite(v) ||
        v < 0 ||
        v > 10000 ||
        Math.abs(v * 100 - Math.round(v * 100)) > 0.00001,
    )
  )
    throw new Error(
      "Enter dollar limits with at most two decimal places, between $0 and $10,000",
    );
  await (
    await database()
  ).query(
    "UPDATE budgets SET daily_limit_cents=$1,monthly_limit_cents=$2,post_limit_cents=$3 WHERE id='owner'",
    values.map((v) => Math.round(v * 100)),
  );
  revalidatePath("/settings");
}
