import nextEnv from "@next/env";
nextEnv.loadEnvConfig(process.cwd());
const { connect, migrate } = await import("../lib/db");
const { env } = await import("../lib/env");
const db = await connect(env().DATABASE_URL);
try {
  await migrate(db);
  console.log("Database migrations complete");
} finally {
  await db.close();
}
