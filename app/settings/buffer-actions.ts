"use server";
import { requireOwner } from "@/lib/auth/session";
import { database } from "@/lib/db";
import { connectBufferAccount } from "@/lib/buffer/accounts";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

export async function discoverBufferChannels() {
  await requireOwner();
  redirect("/settings?buffer=discover");
}
export async function selectBufferChannel(form: FormData) {
  await requireOwner();
  await connectBufferAccount(
    await database(),
    String(form.get("channel") ?? ""),
  );
  revalidatePath("/settings");
  revalidatePath("/ideas");
  redirect("/settings");
}
