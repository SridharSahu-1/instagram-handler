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
  const [pending] = await (
    await database()
  ).query(
    `SELECT s.id FROM scheduled_posts s JOIN drafts d ON d.id=s.draft_id
    WHERE d.account_id=$1 AND s.status IN ('scheduled','preparing','publishing','buffer_pending','needs_reconciliation') LIMIT 1`,
    [String(form.get("id"))],
  );
  if (pending)
    throw new Error(
      "Cancel or resolve this account's pending publications before disconnecting",
    );
  await (
    await database()
  ).query("DELETE FROM accounts WHERE id=$1", [String(form.get("id"))]);
  revalidatePath("/settings");
  revalidatePath("/");
}
export async function probeConnection() {
  await requireOwner();
  const account = (await accounts()).find(
    (a) => a.mode === "live" && a.provider === "instagram",
  );
  if (account) await probeAccount(account.id);
  revalidatePath("/settings");
}
export async function refreshConnection() {
  await requireOwner();
  const account = (await accounts()).find(
    (a) => a.mode === "live" && a.provider === "instagram",
  );
  if (account) await refreshAccount(account.id);
  revalidatePath("/settings");
}
