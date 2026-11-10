import nextEnv from "@next/env";
nextEnv.loadEnvConfig(process.cwd());
const { env } = await import("../lib/env");
if (env().PROVIDER_MODE !== "mock" || env().NODE_ENV === "production")
  throw new Error("Demo setup is local mock-only");
const { database } = await import("../lib/db");
const { connectMock } = await import("../lib/instagram/accounts");
const { getBrand, saveBrand } = await import("../lib/content/brand");
const { generateIdea } = await import("../lib/content/generate");
const { requestProduction } = await import("../lib/media/production");
const { runDueJobs } = await import("../lib/jobs/runner");
const db = await database();
try {
  await connectMock();
  if (!(await getBrand(db)))
    await saveBrand(db, {
      niche: "Practical tools",
      audience: "Developers learning useful workflows",
      language: "English",
      timezone: "UTC",
      pillars: ["Original demos", "Workflows"],
    });
  const [existing] = await db.query<{ id: string }>(
    "SELECT id FROM ideas WHERE topic='Show one useful example, clearly'",
  );
  if (!existing) {
    const id = await generateIdea(
      db,
      "Show one useful example, clearly",
      "carousel",
    );
    await db.query(
      "UPDATE ideas SET state='concept_selected',brief=brief||'{\"chosen\":0}'::jsonb WHERE id=$1",
      [id],
    );
    await requestProduction(db, id, "mock-owner");
  }
  await runDueJobs(5);
  console.log(
    "Local demo ready: simulated account, audience setup, and a rendered carousel awaiting review. No public posts or paid calls.",
  );
} finally {
  await db.close();
}
