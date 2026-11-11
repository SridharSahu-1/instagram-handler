import { randomUUID } from "node:crypto";
import type { Database } from "../db";
import { assertFreeGemini } from "./gemini-free-tier";
import { assertFreeTextModel } from "../content/free-models";
export async function reserve(
  db: Database,
  subject: string,
  provider: string,
  dedupe: string,
  cents: number,
) {
  if (!Number.isSafeInteger(cents) || cents < 1)
    throw new Error(
      "Configure a positive maximum call cost before using a live provider",
    );
  return reserveAmount(db, subject, provider, dedupe, cents);
}
export async function reserveFreeGemini(
  db: Database,
  subject: string,
  provider: string,
  dedupe: string,
  kind: "text" | "audio",
  model: string,
  base?: string,
) {
  assertFreeGemini(kind, model, base);
  return reserveAmount(db, subject, provider, dedupe, 0);
}
export async function reserveFreeText(
  db: Database,
  subject: string,
  dedupe: string,
  modelId: string,
) {
  assertFreeTextModel(modelId);
  return reserveAmount(db, subject, `free-text:${modelId}`, dedupe, 0);
}
async function reserveAmount(
  db: Database,
  subject: string,
  provider: string,
  dedupe: string,
  cents: number,
) {
  return db.transaction(async (tx) => {
    const [budget] = await tx.query<{
      daily_limit_cents: number;
      monthly_limit_cents: number;
      post_limit_cents: number;
    }>("SELECT * FROM budgets WHERE id='owner' FOR UPDATE");
    const [existing] = await tx.query(
      "SELECT id FROM cost_events WHERE dedupe_key=$1",
      [dedupe],
    );
    if (existing)
      throw new Error(
        "This provider request is already reserved; reconcile its result before retrying",
      );
    await tx.query(
      "INSERT INTO cost_subjects(id) VALUES($1) ON CONFLICT DO NOTHING",
      [subject],
    );
    const [usage] = await tx.query<{ used_cents: number }>(
      "SELECT used_cents FROM cost_subjects WHERE id=$1",
      [subject],
    );
    if (usage.used_cents + cents > budget.post_limit_cents)
      throw new Error("Per-post spending limit reached");
    const ok = await tx.query(
      `UPDATE budgets SET day=current_date,month=to_char(current_date,'YYYY-MM'),
      daily_used_cents=(CASE WHEN day=current_date THEN daily_used_cents ELSE 0 END)+$1,
      monthly_used_cents=(CASE WHEN month=to_char(current_date,'YYYY-MM') THEN monthly_used_cents ELSE 0 END)+$1
      WHERE id='owner' AND (CASE WHEN day=current_date THEN daily_used_cents ELSE 0 END)+$1<=daily_limit_cents
      AND (CASE WHEN month=to_char(current_date,'YYYY-MM') THEN monthly_used_cents ELSE 0 END)+$1<=monthly_limit_cents RETURNING id`,
      [cents],
    );
    if (!ok.length) throw new Error("Daily or monthly spending limit reached");
    const id = randomUUID();
    await tx.query(
      "UPDATE cost_subjects SET used_cents=used_cents+$2 WHERE id=$1",
      [subject, cents],
    );
    await tx.query(
      "INSERT INTO cost_events(id,subject_id,provider,dedupe_key,reserved_cents) VALUES($1,$2,$3,$4,$5)",
      [id, subject, provider, dedupe, cents],
    );
    return id;
  });
}
export async function settle(db: Database, id: string, actual: number | null) {
  if (actual === null) {
    await db.query(
      "UPDATE cost_events SET status='needs_reconciliation' WHERE id=$1 AND status='reserved'",
      [id],
    );
    return;
  }
  if (!Number.isSafeInteger(actual) || actual < 0)
    throw new Error("Invalid provider cost");
  await db.transaction(async (tx) => {
    await tx.query("SELECT id FROM budgets WHERE id='owner' FOR UPDATE");
    const [entry] = await tx.query<{
      subject_id: string;
      reserved_cents: number;
      day: string;
      month: string;
      status: string;
    }>("SELECT * FROM cost_events WHERE id=$1 FOR UPDATE", [id]);
    if (!entry || entry.status === "settled") return;
    const delta = actual - entry.reserved_cents;
    await tx.query(
      `UPDATE budgets SET daily_used_cents=daily_used_cents+CASE WHEN day=$2::date THEN $1 ELSE 0 END,
      monthly_used_cents=monthly_used_cents+CASE WHEN month=$3 THEN $1 ELSE 0 END WHERE id='owner'`,
      [delta, entry.day, entry.month],
    );
    await tx.query(
      "UPDATE cost_subjects SET used_cents=used_cents+$2 WHERE id=$1",
      [entry.subject_id, delta],
    );
    await tx.query(
      "UPDATE cost_events SET status='settled',actual_cents=$2 WHERE id=$1",
      [id, actual],
    );
  });
}
