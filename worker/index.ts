import nextEnv from "@next/env";
nextEnv.loadEnvConfig(process.cwd());
const { database } = await import("../lib/db");
const { repairScheduledJobs, runOne } = await import("../lib/jobs/runner");
const db = await database();
let stopping = false;
process.on("SIGINT", () => {
  stopping = true;
});
process.on("SIGTERM", () => {
  stopping = true;
});
console.log(
  "Instagram Handler worker started. Use a separate Postgres database for concurrent web/worker processes.",
);
async function lane(types: string[], maintenance = false) {
  while (!stopping) {
    try {
      if (maintenance) {
        await repairScheduledJobs(db);
        await db.query(
          "INSERT INTO settings(key,value) VALUES('worker_heartbeat',to_jsonb(now())) ON CONFLICT(key) DO UPDATE SET value=excluded.value,updated_at=now()",
        );
      }
      if (!(await runOne(db, types)))
        await new Promise((resolve) => setTimeout(resolve, 2000));
    } catch {
      console.error("Worker cycle failed; retrying after a bounded pause");
      await new Promise((resolve) => setTimeout(resolve, 5000));
    }
  }
}
try {
  await Promise.all([
    lane(["publish", "notify", "metrics", "weekly_report"], true),
    lane(["automatic", "produce", "daily_plan"]),
  ]);
} finally {
  await db.close();
}
