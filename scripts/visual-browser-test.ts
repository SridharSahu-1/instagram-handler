import { spawn } from "node:child_process";
import { mkdir, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import assert from "node:assert/strict";
import { chromium } from "playwright-core";
import sharp from "sharp";
import { connect, migrate } from "../lib/db";
import { saveBrand } from "../lib/content/brand";
import { generateIdea, type Idea } from "../lib/content/generate";
const folder = resolve(".local", `visual-browser-${process.pid}`),
  port = 3102,
  base = `http://127.0.0.1:${port}`;
await mkdir(folder, { recursive: true });
const testEnv = {
  ...process.env,
  NODE_ENV: "development" as const,
  PROVIDER_MODE: "mock",
  DRY_RUN: "1",
  MEDIA_STORAGE: "local",
  APP_URL: base,
  DATABASE_URL: `pglite:${folder}/db`,
  SESSION_SECRET: "visual-browser-fixture-session-secret-32-chars",
  TOKEN_ENCRYPTION_KEY: "visual-browser-fixture-encryption-key-32-chars",
  OWNER_PASSWORD: "visual-browser-fixture-password",
  FREE_LLM_MODE: "0",
  GEMINI_FREE_TIER_ONLY: "0",
  GEMINI_API_KEY: "",
  GOOGLE_GENERATIVE_AI_API_KEY: "",
  GROQ_API_KEY: "",
  OPENROUTER_API_KEY: "",
  TEXT_API_KEY: "",
  TELEGRAM_BOT_TOKEN: "",
  BUFFER_API_KEY: "",
};
Object.assign(process.env, testEnv);
const db = await connect(testEnv.DATABASE_URL);
await migrate(db);
await saveBrand(db, {
  niche: "LOCAL VISUAL REVIEW FIXTURE",
  audience: "Browser test fixtures, not a real account",
  language: "English",
  timezone: "UTC",
  pillars: ["Fixtures"],
});
await db.query(
  "INSERT INTO accounts(id,username,mode) VALUES('fixture-visual-owner','LOCAL_FIXTURE','mock')",
);
const id = await generateIdea(
  db,
  "LOCAL FIXTURE · Sunlight visual review",
  "image",
);
const [idea] = await db.query<Idea>("SELECT * FROM ideas WHERE id=$1", [id]);
idea.concepts[0].hook = "Sunlight has many colours";
idea.concepts[0].payoff = "A local illustrative browser fixture.";
await db.query(
  "UPDATE ideas SET mock=false,concepts=$2::jsonb,state='concept_selected',brief=brief||'{\"chosen\":0}'::jsonb WHERE id=$1",
  [id, JSON.stringify(idea.concepts)],
);
await db.close();
const photo = resolve(folder, "fixture-photo.jpg");
await sharp({
  create: { width: 700, height: 1000, channels: 3, background: "#284877" },
})
  .composite([
    {
      input: Buffer.from(
        '<svg width="700" height="1000"><circle cx="450" cy="360" r="130" fill="#ffe8a8"/></svg>',
      ),
    },
  ])
  .jpeg()
  .toFile(photo);
const server = spawn(
  process.execPath,
  [
    "node_modules/next/dist/bin/next",
    "dev",
    "--webpack",
    "--hostname",
    "127.0.0.1",
    "--port",
    String(port),
  ],
  { env: testEnv, stdio: "pipe", detached: true },
);
let logs = "";
server.stdout.on("data", (c) => (logs = (logs + c).slice(-10000)));
server.stderr.on("data", (c) => (logs = (logs + c).slice(-10000)));
let browser: Awaited<ReturnType<typeof chromium.launch>> | undefined;
try {
  let ready = false;
  for (let i = 0; i < 90; i++) {
    if (server.exitCode !== null)
      throw new Error(`Mock server exited: ${logs}`);
    try {
      ready = (await fetch(`${base}/api/health`)).ok;
    } catch {}
    if (ready) break;
    await new Promise((r) => setTimeout(r, 1000));
  }
  assert.ok(ready, "Mock server readiness");
  browser = await chromium.launch({ headless: true });
  const page = await browser.newPage({
    viewport: { width: 1440, height: 1000 },
  });
  page.setDefaultNavigationTimeout(90000);
  await page.goto(`${base}/ideas`);
  await page.getByLabel("Owner password").fill(testEnv.OWNER_PASSWORD);
  await page.getByRole("button", { name: /Enter your studio/ }).click();
  await page.waitForURL((u) => !u.pathname.includes("/login"));
  await page.goto(`${base}/ideas`);
  const panel = page.locator(`section[id="${id}"]`);
  await panel
    .getByText("Optional: upload or choose visuals yourself", { exact: true })
    .click();
  await panel
    .getByRole("heading", { name: "Match visuals to the content" })
    .waitFor();
  const render = panel.getByRole("button", { name: /Render selected concept/ });
  assert.ok(await render.isDisabled());
  const form = panel.locator("form").filter({
    has: page.getByRole("button", { name: "Save reviewed visual" }),
  });
  await form.locator("input[type=file]").setInputFiles(photo);
  await form.getByText("Credit for a new upload", { exact: true }).click();
  await form
    .getByLabel("Credit", { exact: true })
    .fill("LOCAL GENERATED BROWSER FIXTURE");
  await form
    .getByLabel("What does this visual actually show?")
    .fill("Sunlight fixture illustration");
  await form.getByRole("checkbox").check();
  await form.getByRole("button", { name: "Save reviewed visual" }).click();
  await panel
    .getByText("Visual saved and matched to this statement.")
    .waitFor();
  await render.waitFor();
  assert.ok(await render.isEnabled());
  const image = panel.getByRole("img", {
    name: "Sunlight fixture illustration",
  });
  await image.waitFor();
  const url = await image.getAttribute("src");
  assert.ok(url);
  const sourceId = url!.split("/").at(-1)!;
  assert.equal(
    (await page.request.get(`${base}/api/media/${sourceId}`)).status(),
    404,
  );
  assert.equal((await page.request.get(`${base}${url}`)).status(), 200);
  await page.screenshot({
    path: resolve(folder, "reviewed-desktop.png"),
    fullPage: true,
  });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.screenshot({
    path: resolve(folder, "reviewed-mobile-before-check.png"),
    fullPage: true,
  });
  const overflow = await page.evaluate(() =>
    Array.from(document.querySelectorAll("body *"))
      .filter((e) => e.getBoundingClientRect().right > innerWidth + 1)
      .map((e) => ({
        tag: e.tagName,
        class: e.className,
        width: e.getBoundingClientRect().width,
        right: e.getBoundingClientRect().right,
      }))
      .slice(0, 15),
  );
  if (
    overflow.length &&
    (await page.evaluate(
      () => document.documentElement.scrollWidth > innerWidth,
    ))
  )
    console.log(JSON.stringify({ overflow }));
  assert.equal(
    await page.evaluate(
      () => document.documentElement.scrollWidth > window.innerWidth,
    ),
    false,
  );
  await page.screenshot({
    path: resolve(folder, "reviewed-mobile.png"),
    fullPage: true,
  });
  const selected = panel.locator("form.concept-card").first();
  await selected
    .getByLabel("Opening hook")
    .fill("A changed statement about sunlight");
  await selected
    .getByRole("checkbox", { name: /I reviewed the claims/ })
    .check();
  await selected
    .getByRole("button", { name: "Save & select this concept" })
    .click();
  await panel.getByText("VISUAL NEEDED", { exact: false }).waitFor();
  assert.ok(await render.isDisabled());
  const anonymous = await browser.newContext();
  const anon = await anonymous.request.get(`${base}${url}`);
  assert.ok([200, 302, 303, 307].includes(anon.status()));
  assert.ok(anon.url().includes("/login"));
  await anonymous.close();
  // Re-review the edited statement, then exercise the actual on-demand render UI.
  await form.locator("input[type=file]").setInputFiles(photo);
  if (!(await form.getByLabel("Credit", { exact: true }).isVisible()))
    await form.getByText("Credit for a new upload", { exact: true }).click();
  await form
    .getByLabel("Credit", { exact: true })
    .fill("LOCAL GENERATED BROWSER FIXTURE");
  await form
    .getByLabel("What does this visual actually show?")
    .fill("Sunlight fixture illustration");
  await form.getByRole("checkbox").check();
  await form.getByRole("button", { name: "Save reviewed visual" }).click();
  await page.waitForFunction(() =>
    Array.from(document.querySelectorAll("button")).some(
      (b) => b.textContent?.includes("Render selected concept") && !b.disabled,
    ),
  );
  const renderResponse = page.waitForResponse(
    (r) => r.url().endsWith("/api/render") && r.request().method() === "POST",
    { timeout: 120000 },
  );
  await render.click();
  const response = await renderResponse;
  assert.equal(response.status(), 200);
  const outcome = await response.json();
  assert.equal(outcome.status, "completed");
  assert.ok(outcome.draftId);
  await page.waitForURL((u) => u.pathname === `/drafts/${outcome.draftId}`, {
    timeout: 30000,
  });
  await page.screenshot({
    path: resolve(folder, "rendered-draft.png"),
    fullPage: true,
  });
  // The default path must finish without opening any upload/review controls.
  for (const format of ["image", "reel"]) {
    await page.goto(`${base}/ideas`);
    const automatic = page
      .locator("form")
      .filter({ has: page.locator('input[name="topic"]:visible') })
      .first();
    await automatic
      .getByLabel("Your next topic", { exact: true })
      .fill(`LOCAL FIXTURE automatic ${format} ${process.pid}`);
    await automatic.getByLabel("Format", { exact: true }).selectOption(format);
    if (format === "reel") {
      const length = automatic.getByLabel("Target length (seconds)");
      assert.equal(await length.getAttribute("min"), "15");
      assert.equal(await length.getAttribute("max"), "180");
      await length.fill("15");
      await automatic.getByLabel("Reel visuals").selectOption("animated_cat");
    } else {
      assert.equal(
        await automatic.getByLabel("Target length (seconds)").count(),
        0,
      );
      await page.route("**/api/generate", (route) =>
        route.fulfill({
          status: 503,
          contentType: "application/json",
          body: JSON.stringify({
            error: "LOCAL FIXTURE temporary provider outage",
          }),
        }),
      );
      await automatic
        .getByRole("button", { name: "Generate automatically ↗", exact: true })
        .click();
      await automatic.getByRole("alert").waitFor();
      assert.equal(
        await automatic
          .getByLabel("Your next topic", { exact: true })
          .inputValue(),
        `LOCAL FIXTURE automatic ${format} ${process.pid}`,
      );
      assert.equal(
        await automatic.getByLabel("Format", { exact: true }).inputValue(),
        format,
      );
      await page.unroute("**/api/generate");
    }
    const started = page.waitForRequest(
      (request) =>
        request.url().endsWith("/api/generate") &&
        request.method() === "POST" &&
        request.postDataJSON().mode === "start",
    );
    await automatic
      .getByRole("button", { name: "Generate automatically ↗", exact: true })
      .click();
    if (format === "reel") {
      assert.deepEqual((await started).postDataJSON().reel, {
        targetSeconds: 15,
        visualStyle: "animated_cat",
      });
    } else {
      assert.equal((await started).postDataJSON().reel, undefined);
    }
    await page.waitForURL((u) => u.pathname.startsWith("/drafts/"), {
      timeout: 240000,
    });
    await page.screenshot({
      path: resolve(folder, `automatic-${format}-draft.png`),
      fullPage: true,
    });
  }
  await writeFile(
    resolve(folder, "report.json"),
    JSON.stringify(
      {
        status: "passed",
        scope:
          "isolated mock server; fixture-only account/content/media; no providers or publishing",
        checks: [
          "owner login",
          "live-style missing visual gate",
          "upload and visual review",
          "authenticated private preview",
          "public source exclusion",
          "text edit invalidates visual review",
          "mobile overflow",
          "anonymous source requires login",
          "reviewed concept renders through owner UI and exact queued job into draft review",
          "one-click automatic image and Reel fixture creation without file uploads or visual checkboxes",
          "Reel duration and animation controls persist in the generation request",
          "temporary generation errors preserve entered topic and format for retry",
        ],
        screenshots: folder,
      },
      null,
      2,
    ),
  );
  console.log(`Visual review browser checks passed: ${folder}`);
} catch (e) {
  await writeFile(resolve(folder, "server.log"), logs);
  throw e;
} finally {
  await browser?.close();
  if (server.pid) {
    try {
      process.kill(-server.pid, "SIGTERM");
    } catch {
      server.kill("SIGTERM");
    }
  }
}
