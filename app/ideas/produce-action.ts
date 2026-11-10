"use server";
import { requireOwner } from "@/lib/auth/session";
import { database } from "@/lib/db";
import { requestProduction } from "@/lib/media/production";
import { revalidatePath } from "next/cache";
export async function produceConcept(form: FormData) {
  await requireOwner();
  await requestProduction(
    await database(),
    String(form.get("id")),
    String(form.get("account")),
  );
  revalidatePath("/ideas");
  revalidatePath("/calendar");
}
