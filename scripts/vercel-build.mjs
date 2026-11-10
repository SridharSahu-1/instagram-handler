import { spawnSync } from "node:child_process";

function run(script) {
  const result = spawnSync("pnpm", [script], { stdio: "inherit" });
  if (result.status !== 0) process.exit(result.status ?? 1);
}

// Production releases apply checksummed migrations before serving new code.
// Unconfigured shell deployments and previews can build without database access.
if (process.env.VERCEL_ENV === "production" && process.env.DATABASE_URL) {
  run("db:migrate");
}
run("build");
if (
  process.env.VERCEL_ENV === "production" &&
  process.env.TELEGRAM_SETUP_ON_DEPLOY === "1"
) {
  run("telegram:setup");
}
