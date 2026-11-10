import { configureTelegram } from "../lib/telegram/setup";

try {
  const result = await configureTelegram();
  console.log(
    `Telegram webhook verified for @${result.username}; owner command check passed`,
  );
} catch (error) {
  console.error(
    error instanceof Error ? error.message : "Telegram setup failed",
  );
  process.exitCode = 1;
}
