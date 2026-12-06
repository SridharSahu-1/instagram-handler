import nextEnv from "@next/env";
import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import { chromium } from "playwright-core";
nextEnv.loadEnvConfig(process.cwd());
const base = process.env.E2E_BASE_URL ?? "http://127.0.0.1:3100";
// Refuse to operate on a production account. This test changes mock studio settings.
if (
  process.env.PROVIDER_MODE !== "mock" ||
  process.env.NODE_ENV === "production"
)
  throw new Error("Browser checks require local mock mode");
const response = await fetch(`${base}/api/health`).catch(() => null);
if (!response?.ok)
  throw new Error(
    "Start pnpm dev outside a socket-restricted sandbox before running browser checks",
  );
const browser = await chromium.launch({
  headless: true,
  ...(process.env.PLAYWRIGHT_EXECUTABLE_PATH
    ? { executablePath: process.env.PLAYWRIGHT_EXECUTABLE_PATH }
    : {}),
});
try {
  const page = await browser.newPage({
    viewport: { width: 1440, height: 1000 },
  });
  await page.goto(base);
  await page.waitForURL("**/login");
  await page.getByLabel("Owner password").fill("incorrect-password");
  await page.getByRole("button", { name: /Enter your studio/ }).click();
  await page.getByRole("alert").waitFor();
  await page
    .getByLabel("Owner password")
    .fill(process.env.OWNER_PASSWORD ?? "");
  await page.getByRole("button", { name: /Enter your studio/ }).click();
  await page.getByRole("heading", { name: /Your studio/ }).waitFor();
  await mkdir(".local/screenshots", { recursive: true });
  await page.screenshot({
    path: ".local/screenshots/overview.png",
    fullPage: true,
  });
  await page.getByRole("link", { name: /Setup & connections/ }).click();
  await page.getByRole("button", { name: "Connect simulated account" }).click();
  await page.getByText("Simulated connection", { exact: true }).waitFor();
  await page.getByLabel("Niche", { exact: true }).fill("Practical tools");
  await page
    .getByLabel("Who are you creating for?")
    .fill("Developers who want practical examples");
  await page
    .getByLabel("Content pillars (one per line)")
    .fill("Original demos\nWorkflows");
  await page.getByRole("button", { name: "Save creative direction" }).click();
  await page.getByRole("link", { name: "Ideas & research" }).click();
  await page
    .getByText("Optional: develop and edit concepts manually", { exact: true })
    .click();
  await page
    .locator('details form input[name="topic"]')
    .fill(`A browser-tested workflow ${Date.now()}`);
  await page
    .getByRole("button", { name: /Research & create 3 concepts/ })
    .click();
  await page
    .getByRole("checkbox", { name: /I reviewed the claims/ })
    .first()
    .check();
  await page
    .getByRole("button", { name: "Save & select this concept" })
    .first()
    .click();
  await page
    .getByText("Optional: upload or choose visuals yourself", { exact: true })
    .first()
    .click();
  await page.getByRole("button", { name: /Render selected concept/ }).click();
  await page.getByRole("link", { name: "Publishing calendar" }).click();
  await page.getByRole("button", { name: "Run due jobs locally" }).click();
  await page.getByRole("link", { name: "Draft studio" }).click();
  const firstDraft = page.locator("a.draft-row").first();
  assert.ok(await firstDraft.count());
  await firstDraft.click();
  await page.getByRole("button", { name: /Approve & schedule/ }).click();
  await page.getByRole("link", { name: "Publishing calendar" }).click();
  await page.getByRole("button", { name: "Run due jobs locally" }).click();
  await page.getByText("simulated", { exact: true }).first().waitFor();
  await page.setViewportSize({ width: 390, height: 844 });
  assert.equal(
    await page.evaluate(
      () => document.documentElement.scrollWidth > window.innerWidth,
    ),
    false,
  );
  await page.screenshot({
    path: ".local/screenshots/calendar-mobile.png",
    fullPage: true,
  });
  console.log(
    "Browser flow passed: access, mock connection, setup, concepts, render, approval, simulation, responsive layout",
  );
} finally {
  await browser.close();
}
