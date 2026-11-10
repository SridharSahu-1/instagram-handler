import { randomUUID } from "node:crypto";
import type { Database } from "../db";
import { env } from "../env";
import { approveAndSchedule, setPaused, type Draft } from "../content/drafts";
async function telegram(method: string, body: Record<string, unknown>) {
  const token = process.env.TELEGRAM_BOT_TOKEN;
  if (!token) throw new Error("Telegram is not configured");
  try {
    const response = await fetch(
      `https://api.telegram.org/bot${token}/${method}`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(15000),
      },
    );
    if (!response.ok) throw new Error();
    const data = await response.json();
    if (!data.ok) throw new Error();
    return data;
  } catch {
    throw new Error(
      "Telegram delivery failed; review remains available in the dashboard",
    );
  }
}
export async function notifyReview(db: Database, draftId: string) {
  const chat = process.env.TELEGRAM_CHAT_ID;
  if (
    !process.env.TELEGRAM_BOT_TOKEN ||
    !chat ||
    env().PROVIDER_MODE === "mock"
  )
    return;
  const [draft] = await db.query<Draft>("SELECT * FROM drafts WHERE id=$1", [
    draftId,
  ]);
  if (!draft || draft.state !== "final_review") return;
  const buttons = [];
  for (const [action, label] of [
    ["approve", "Approve for next worker run"],
    ["skip", "Skip this revision"],
  ]) {
    const id = randomUUID();
    await db.query(
      "INSERT INTO telegram_actions(id,draft_id,revision,hash,action) VALUES($1,$2,$3,$4,$5)",
      [id, draftId, draft.revision, draft.revision_hash, action],
    );
    buttons.push([{ text: label, callback_data: id }]);
  }
  buttons.unshift([
    {
      text: "Open final media & caption",
      url: `${env().APP_URL}/drafts/${draftId}`,
    },
  ]);
  await telegram("sendMessage", {
    chat_id: chat,
    text: `Ready for review: ${draft.topic}\n${draft.format} · revision ${draft.revision}\n${draft.caption.slice(0, 700)}\n\nOpen the final preview before approving.`,
    reply_markup: { inline_keyboard: buttons },
  });
}
export type TelegramUpdate = {
  message?: { text?: string; chat: { id: number }; from?: { id: number } };
  callback_query?: {
    id: string;
    data?: string;
    from: { id: number };
    message?: { chat: { id: number } };
  };
};
export async function handleTelegram(db: Database, update: TelegramUpdate) {
  const callback = update.callback_query;
  const from = callback?.from.id ?? update.message?.from?.id,
    chat = callback?.message?.chat.id ?? update.message?.chat.id;
  if (
    !process.env.TELEGRAM_OWNER_ID ||
    !process.env.TELEGRAM_CHAT_ID ||
    String(from) !== process.env.TELEGRAM_OWNER_ID ||
    String(chat) !== process.env.TELEGRAM_CHAT_ID
  )
    return;
  if (callback) {
    if (!callback.data || !/^[a-f0-9-]{36}$/.test(callback.data)) return;
    await db.transaction(async (tx) => {
      const [action] = await tx.query<{
        draft_id: string;
        revision: number;
        hash: string;
        action: string;
      }>(
        "UPDATE telegram_actions SET used=true WHERE id=$1 AND used=false AND expires_at>now() RETURNING *",
        [callback.data],
      );
      if (!action) return;
      if (action.action === "approve")
        await approveAndSchedule(
          tx,
          action.draft_id,
          action.revision,
          action.hash,
          new Date(),
        );
      else
        await tx.query(
          "UPDATE drafts SET state='canceled' WHERE id=$1 AND revision=$2 AND revision_hash=$3 AND state='final_review'",
          [action.draft_id, action.revision, action.hash],
        );
    });
    await telegram("answerCallbackQuery", {
      callback_query_id: callback.id,
      text: "Action processed. Check the studio for the current state.",
    });
    return;
  }
  const command = update.message?.text?.trim().split(/\s+/)[0];
  if (command === "/start" || command === "/help") {
    await telegram("sendMessage", {
      chat_id: chat,
      text: `Your Instagram Handler chat is connected.\n\nUse /status to open your studio, /new for ideas, /stats for insights, /pause to pause publishing, and /resume to resume it.\n\nDraft review messages will include preview, approve, and skip buttons.\n\nComplete any remaining studio setup here: ${env().APP_URL}`,
    });
    return;
  }
  if (command === "/pause" || command === "/resume")
    await setPaused(db, command === "/pause");
  if (
    ["/pause", "/resume", "/status", "/new", "/stats"].includes(command ?? "")
  )
    await telegram("sendMessage", {
      chat_id: chat,
      text:
        command === "/pause"
          ? "Publishing paused. Requests already in flight cannot be recalled."
          : command === "/resume"
            ? "Publishing resumed."
            : `Open your studio for ${command === "/new" ? "new ideas and content" : command === "/stats" ? "performance insights" : "account and queue status"}: ${env().APP_URL}`,
    });
}
