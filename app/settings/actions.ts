"use server";
import { requireOwner } from "@/lib/auth/session";
import { database } from "@/lib/db";
import {
  accounts,
  connectMock,
  probeAccount,
  refreshAccount,
} from "@/lib/instagram/accounts";
import { revalidatePath } from "next/cache";
export async function addMockAccount() {
  await requireOwner();
  await connectMock();
  revalidatePath("/");
  revalidatePath("/settings");
}
export async function disconnectAccount(form: FormData) {
  await requireOwner();
  await (
    await database()
  ).query("DELETE FROM accounts WHERE id=$1", [String(form.get("id"))]);
  revalidatePath("/settings");
  revalidatePath("/");
}
export async function probeConnection() {
  await requireOwner();
  const account = (await accounts()).find((a) => a.mode === "live");
  if (account) await probeAccount(account.id);
  revalidatePath("/settings");
}
export async function refreshConnection() {
  await requireOwner();
  const account = (await accounts()).find((a) => a.mode === "live");
  if (account) await refreshAccount(account.id);
  revalidatePath("/settings");
}
