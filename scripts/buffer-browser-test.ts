import { spawn } from "node:child_process";
import { mkdir, rm } from "node:fs/promises";
import { resolve } from "node:path";
import assert from "node:assert/strict";
import { chromium } from "playwright-core";
import sharp from "sharp";
import { connect, migrate } from "../lib/db";

const port = Number(process.env.BUFFER_E2E_PORT ?? "3101");
const base = `http://127.0.0.1:${port}`;
const folder = resolve(".local", `buffer-browser-${process.pid}`);
await mkdir(folder, { recursive: true });
const db = await connect(`pglite:${folder}/db`);
await migrate(db);
await db.close();
const testEnv = {
  ...process.env,
  NODE_ENV: "development" as const,
  PROVIDER_MODE: "mock",
  DRY_RUN: "1",
  MEDIA_STORAGE: "local",
  APP_URL: base,
  DATABASE_URL: `pglite:${folder}/db`,
  SESSION_SECRET: "buffer-browser-fixture-secret-at-least-32-characters",
  TOKEN_ENCRYPTION_KEY: "buffer-browser-fixture-key-at-least-32-characters",
  OWNER_PASSWORD: "buffer-browser-owner-fixture",
  BUFFER_API_KEY: "fixture-only",
  BUFFER_BROWSER_FIXTURE: "1",
  TELEGRAM_BOT_TOKEN: "",
  GEMINI_API_KEY: "",
  TEXT_API_KEY: "",
  NODE_OPTIONS: `--require ${resolve("tests/fixtures/buffer-preload.cjs")}`,
};
const server = spawn(
  process.execPath,
  [
    "node_modules/next/dist/bin/next",
    "dev",
    "--hostname",
    "127.0.0.1",
    "--port",
    String(port),
  ],
  { env: testEnv, stdio: "pipe" },
);
let output = "";
server.stdout.on("data", (c) => {
  output = (output + c).slice(-6000);
});
server.stderr.on("data", (c) => {
  output = (output + c).slice(-6000);
});
let browser: Awaited<ReturnType<typeof chromium.launch>> | undefined;
try {
  let ready = false;
  for (let i = 0; i < 90; i++) {
    if (server.exitCode !== null)
      throw new Error(`Fixture server stopped: ${output}`);
    try {
      ready = (await fetch(`${base}/api/health`)).ok;
    } catch {}
    if (ready) break;
    await new Promise((r) => setTimeout(r, 1000));
  }
  if (!ready) throw new Error(`Fixture server did not start: ${output}`);
  browser = await chromium.launch({
    headless: true,
    ...(process.env.PLAYWRIGHT_EXECUTABLE_PATH
      ? { executablePath: process.env.PLAYWRIGHT_EXECUTABLE_PATH }
      : {}),
  });
  const page = await browser.newPage({
    viewport: { width: 1440, height: 1000 },
  });
  await page.goto(`${base}/settings`);
  await page.waitForURL("**/login");
  await page.getByLabel("Owner password").fill(testEnv.OWNER_PASSWORD);
  await page.getByRole("button", { name: /Enter your studio/ }).click();
  await page.waitForURL(`${base}/`);
  await page.goto(`${base}/settings`);
  await page.getByRole("heading", { name: "Publish through Buffer" }).waitFor();
  await page
    .getByRole("button", { name: "Load Instagram channels from Buffer" })
    .click();
  await page
    .getByRole("button", { name: "Use @buffer_fixture_only via Buffer" })
    .click();
  await page.getByText("Publishing through Buffer", { exact: true }).waitFor();
  await page.goto(`${base}/drafts`);
  await page
    .getByLabel("Topic", { exact: true })
    .fill("BUFFER BROWSER FIXTURE — not a real post");
  await page
    .getByLabel("Caption", { exact: true })
    .fill("Fixture-only caption for a simulated Buffer handoff.");
  const bytes = await sharp({
    create: { width: 1080, height: 1350, channels: 3, background: "#2333aa" },
  })
    .jpeg()
    .toBuffer();
  await page.getByLabel("Final JPEG images or MP4 video").setInputFiles({
    name: "fixture-only.jpg",
    mimeType: "image/jpeg",
    buffer: bytes,
  });
  await page.getByRole("button", { name: /Create review draft/ }).click();
  await page.waitForURL(/\/drafts\/[^/]+$/);
  await page.getByRole("button", { name: /Approve & schedule/ }).click();
  await page
    .getByText(/Editing scheduled content requires a new approval/)
    .waitFor();
  await page.goto(`${base}/calendar`);
  await page.getByRole("button", { name: "Run due jobs locally" }).click();
  await page.getByText("simulated", { exact: true }).first().waitFor();
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(`${base}/settings`);
  assert.equal(
    await page.evaluate(
      () => document.documentElement.scrollWidth > window.innerWidth,
    ),
    false,
  );
  await page.screenshot({
    path: `${folder}/buffer-settings-mobile.png`,
    fullPage: true,
  });
  console.log(
    `Buffer browser flow passed: login, discovery, channel selection, upload, revision approval, simulation, mobile layout. Fixture artifacts: ${folder}`,
  );
} finally {
  await browser?.close();
  server.kill("SIGTERM");
  await new Promise<void>((r) => {
    if (server.exitCode !== null) r();
    else server.once("exit", () => r());
  });
  await rm(`${folder}/db`, { recursive: true, force: true });
}
