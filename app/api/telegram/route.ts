import { database } from "@/lib/db";
import { equalSecret } from "@/lib/crypto";
import { handleTelegram, type TelegramUpdate } from "@/lib/telegram/bot";
export async function POST(request: Request) {
  const expected = process.env.TELEGRAM_WEBHOOK_SECRET,
    provided = request.headers.get("x-telegram-bot-api-secret-token");
  if (!expected || !provided || !equalSecret(expected, provided))
    return Response.json({ error: "Unauthorized" }, { status: 401 });
  try {
    await handleTelegram(
      await database(),
      (await request.json()) as TelegramUpdate,
    );
    return Response.json({ ok: true });
  } catch {
    return Response.json(
      { error: "Action could not finish. Check the dashboard." },
      { status: 400 },
    );
  }
}
