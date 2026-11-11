import nextEnv from "@next/env";
nextEnv.loadEnvConfig(process.cwd());

// Explicit live diagnostic command, separate from tests and builds.
// Use Google/Groq keys belonging to free or unbilled projects.
process.env.FREE_LLM_MODE = "1";
const { connect, migrate } = await import("../lib/db");
const { freeModels, modelKey } = await import("../lib/content/free-models");
const { generateFreeJson } = await import("../lib/content/free-text");
const db = await connect("pglite:");
await migrate(db);
let missing = 0;
let failed = 0;
try {
  for (const model of freeModels) {
    if (!modelKey(model)) {
      console.log(
        JSON.stringify({
          model: model.name,
          status: "missing_key",
          key: model.keyName,
        }),
      );
      missing++;
      continue;
    }
    process.env.FREE_TEXT_MODELS = model.id;
    try {
      await generateFreeJson(db, {
        subject: `smoke:${model.id}`,
        dedupe: `smoke:${model.id}`,
        maxTokens: 256,
        messages: [
          {
            role: "user",
            content: 'Return only this JSON object: {"probe":"ok"}',
          },
        ],
        parse(value) {
          if (
            !value ||
            typeof value !== "object" ||
            !("probe" in value) ||
            value.probe !== "ok"
          )
            throw new Error();
          return true;
        },
      });
      console.log(
        JSON.stringify({ model: model.name, status: "validated_live_json" }),
      );
    } catch {
      // Diagnostics in the isolated DB contain only sanitized classifications.
      const events = await db.query<{
        detail: { reason?: string; status?: number };
      }>(
        "SELECT detail FROM audit_logs WHERE action='free_text_failure' AND detail->>'model'=$1 ORDER BY id DESC LIMIT 1",
        [model.id],
      );
      console.log(
        JSON.stringify({
          model: model.name,
          status: "failed_or_rate_limited",
          reason: events[0]?.detail.reason ?? "quota_or_configuration",
          httpStatus: events[0]?.detail.status,
        }),
      );
      failed++;
    }
  }
} finally {
  await db.close();
}
process.exitCode = failed ? 1 : missing ? 2 : 0;
