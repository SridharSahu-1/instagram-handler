import { afterEach, describe, expect, it, vi } from "vitest";
import { handleTelegram } from "../lib/telegram/bot";
import type { Database } from "../lib/db";
import { configureTelegram } from "../lib/telegram/setup";

describe("Telegram onboarding", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });
  it("acknowledges start/help for the configured owner and ignores other senders", async () => {
    vi.stubEnv("TELEGRAM_OWNER_ID", "100");
    vi.stubEnv("TELEGRAM_CHAT_ID", "200");
    vi.stubEnv("TELEGRAM_BOT_TOKEN", "test-token");
    vi.stubEnv("SESSION_SECRET", "s".repeat(40));
    vi.stubEnv("TOKEN_ENCRYPTION_KEY", "k".repeat(40));
    vi.stubEnv("OWNER_PASSWORD", "test-owner-password");
    vi.stubEnv("APP_URL", "https://studio.example.com");
    vi.stubEnv("NODE_ENV", "test");
    const query = vi.fn();
    const db = { query } as unknown as Database;
    const remote = vi
      .fn()
      .mockImplementation(async () => Response.json({ ok: true }));
    vi.stubGlobal("fetch", remote);
    await handleTelegram(db, {
      message: { from: { id: 999 }, chat: { id: 200 }, text: "/start" },
    });
    await handleTelegram(db, {
      message: { from: { id: 100 }, chat: { id: 999 }, text: "/help" },
    });
    expect(remote).not.toHaveBeenCalled();
    for (const command of ["/start", "/help"]) {
      await handleTelegram(db, {
        message: { from: { id: 100 }, chat: { id: 200 }, text: command },
      });
    }
    expect(remote).toHaveBeenCalledTimes(2);
    const message = JSON.parse(remote.mock.calls[0][1].body);
    expect(message.chat_id).toBe(200);
    expect(message.text).toContain("Your Instagram Handler chat is connected");
    expect(message.text).toContain("https://studio.example.com");
    expect(query).not.toHaveBeenCalled();
  });
});

describe("Telegram webhook setup", () => {
  const source = {
    APP_URL: "https://studio.example.com",
    TELEGRAM_BOT_TOKEN: "123:private-bot-token",
    TELEGRAM_WEBHOOK_SECRET: "private-webhook-secret",
    TELEGRAM_OWNER_ID: "100",
    TELEGRAM_CHAT_ID: "200",
  };
  afterEach(() => vi.unstubAllGlobals());

  it("preserves pending updates, configures owner commands and checks the authenticated deployed handler", async () => {
    let hookReads = 0;
    const remote = vi.fn(async (url: string) => {
      const path = new URL(url).pathname;
      if (path === "/api/readiness") return Response.json({ status: "ready" });
      if (path === "/api/telegram") return Response.json({ ok: true });
      if (path.endsWith("/getMe"))
        return Response.json({
          ok: true,
          result: { id: 123, is_bot: true, username: "studio_bot" },
        });
      if (path.endsWith("/getWebhookInfo"))
        return Response.json({
          ok: true,
          result: { url: hookReads++ ? source.APP_URL + "/api/telegram" : "" },
        });
      return Response.json({ ok: true, result: true });
    });
    vi.stubGlobal("fetch", remote);
    const result = await configureTelegram(source);
    expect(result).toEqual({
      username: "studio_bot",
      webhookConfigured: true,
      ownerCommandChecked: true,
    });
    const calls = remote.mock.calls as unknown as [string, RequestInit][];
    const hook = calls.find(([url]) => url.endsWith("/setWebhook"))!;
    expect(JSON.parse(hook[1].body as string)).toMatchObject({
      url: source.APP_URL + "/api/telegram",
      drop_pending_updates: false,
      secret_token: source.TELEGRAM_WEBHOOK_SECRET,
    });
    const commands = calls.find(([url]) => url.endsWith("/setMyCommands"))!;
    expect(JSON.parse(commands[1].body as string).scope).toEqual({
      type: "chat",
      chat_id: 200,
    });
    const probe = calls.find(
      ([url]) => url === source.APP_URL + "/api/telegram",
    )!;
    expect(probe[1].headers).toMatchObject({
      "X-Telegram-Bot-Api-Secret-Token": source.TELEGRAM_WEBHOOK_SECRET,
    });
    expect(JSON.parse(probe[1].body as string).message).toMatchObject({
      from: { id: 100 },
      chat: { id: 200 },
      text: "/help",
    });
    expect(JSON.stringify(result)).not.toContain("private");
  });

  it("does not replace another application's webhook", async () => {
    const remote = vi.fn(async (url: string) => {
      if (url.endsWith("/api/readiness"))
        return Response.json({ status: "ready" });
      if (url.endsWith("/getMe"))
        return Response.json({ ok: true, result: { id: 123, is_bot: true } });
      return Response.json({
        ok: true,
        result: { url: "https://other.example.com/hook" },
      });
    });
    vi.stubGlobal("fetch", remote);
    await expect(configureTelegram(source)).rejects.toThrow(
      "different webhook",
    );
    expect(
      remote.mock.calls.some(([url]) => /setWebhook|setMyCommands/.test(url)),
    ).toBe(false);
  });

  it("rejects incomplete configuration before network requests and redacts provider errors", async () => {
    const remote = vi
      .fn()
      .mockRejectedValue(new Error(source.TELEGRAM_BOT_TOKEN));
    vi.stubGlobal("fetch", remote);
    await expect(configureTelegram({})).rejects.toThrow(
      "Complete Telegram setup",
    );
    expect(remote).not.toHaveBeenCalled();
    await expect(configureTelegram(source)).rejects.toThrow(
      "Telegram setup request failed",
    );
  });
});
