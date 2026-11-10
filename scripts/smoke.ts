import nextEnv from "@next/env";
nextEnv.loadEnvConfig(process.cwd());
const { connect } = await import("../lib/db");
const { env } = await import("../lib/env");
const e = env();
const db = await connect(e.DATABASE_URL);
try {
  await db.query("SELECT 1 FROM accounts LIMIT 1");
  console.log(
    `Database: OK; provider mode: ${e.PROVIDER_MODE}; dry-run: ${e.DRY_RUN}`,
  );
  console.log(
    e.META_APP_ID && e.META_APP_SECRET
      ? "Meta configuration present (live access not yet verified)"
      : "Meta not configured; local mock mode is available",
  );
} finally {
  await db.close();
}
