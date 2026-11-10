type SetupEnvironment = Record<string, string | undefined>;

export async function configureTelegram(
  source: SetupEnvironment = process.env,
) {
  const required = [
    "APP_URL",
    "TELEGRAM_BOT_TOKEN",
    "TELEGRAM_WEBHOOK_SECRET",
    "TELEGRAM_OWNER_ID",
    "TELEGRAM_CHAT_ID",
  ];
  if (required.some((key) => !source[key]))
    throw new Error("Complete Telegram setup configuration first");
  const app = new URL(source.APP_URL!);
  const owner = Number(source.TELEGRAM_OWNER_ID),
    chat = Number(source.TELEGRAM_CHAT_ID);
  if (
    app.protocol !== "https:" ||
    app.username ||
    app.password ||
    !Number.isSafeInteger(owner) ||
    owner <= 0 ||
    !Number.isSafeInteger(chat) ||
    chat === 0 ||
    !/^[A-Za-z0-9_-]{1,256}$/.test(source.TELEGRAM_WEBHOOK_SECRET!)
  )
    throw new Error("Invalid Telegram setup configuration");
  const webhook = new URL("/api/telegram", app).href;
  const request = async (
    url: string,
    options: RequestInit = {},
    stage = "app readiness",
  ) => {
    let status: number | undefined;
    try {
      const response = await fetch(url, {
        ...options,
        redirect: "error",
        signal: AbortSignal.timeout(20000),
      });
      status = response.status;
      if (!response.ok) throw new Error();
      return await response.json();
    } catch {
      throw new Error(
        `Telegram setup request failed at ${stage}${status ? ` (HTTP ${status})` : " (network error)"}; check app readiness and provider connectivity`,
      );
    }
  };
  const call = async (method: string, data: Record<string, unknown> = {}) => {
    const result = await request(
      `https://api.telegram.org/bot${source.TELEGRAM_BOT_TOKEN}/${method}`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(data),
      },
      method,
    );
    if (result.ok !== true)
      throw new Error(`Telegram rejected ${method}; check bot configuration`);
    return result.result;
  };
  const ready = await request(new URL("/api/readiness", app).href);
  if (ready.status !== "ready")
    throw new Error("The app must be ready before Telegram setup");
  const me = await call("getMe");
  if (!me.is_bot || me.id !== Number(source.TELEGRAM_BOT_TOKEN!.split(":")[0]))
    throw new Error("Bot identity validation failed");
  const previous = await call("getWebhookInfo");
  if (previous.url && previous.url !== webhook)
    throw new Error(
      "This bot already has a different webhook; review it before reconnecting",
    );
  await call("setMyCommands", {
    scope: { type: "chat", chat_id: chat },
    commands: [
      { command: "start", description: "Connect and show available commands" },
      { command: "help", description: "Show available commands" },
      { command: "status", description: "Open your Instagram studio" },
      { command: "new", description: "Open ideas and content" },
      { command: "stats", description: "Open performance insights" },
      { command: "pause", description: "Pause publishing" },
      { command: "resume", description: "Resume publishing" },
    ],
  });
  await call("setWebhook", {
    url: webhook,
    secret_token: source.TELEGRAM_WEBHOOK_SECRET,
    allowed_updates: ["message", "callback_query"],
    max_connections: 2,
    drop_pending_updates: false,
  });
  const installed = await call("getWebhookInfo");
  if (installed.url !== webhook)
    throw new Error("Telegram webhook verification failed");
  // Exercise the deployed authenticated handler; this sends /help only to the owner.
  const probe = await request(
    webhook,
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Telegram-Bot-Api-Secret-Token": source.TELEGRAM_WEBHOOK_SECRET!,
      },
      body: JSON.stringify({
        message: { from: { id: owner }, chat: { id: chat }, text: "/help" },
      }),
    },
    "owner command check",
  );
  if (probe.ok !== true) throw new Error("Telegram command check failed");
  return {
    username: me.username as string,
    webhookConfigured: true,
    ownerCommandChecked: true,
  };
}
