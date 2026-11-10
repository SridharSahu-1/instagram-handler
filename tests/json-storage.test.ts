import { afterEach, describe, expect, it } from "vitest";
import postgres from "postgres";
import { connect, migrate, type Database } from "../lib/db";
import { postgresJsonTypes } from "../lib/db/json-types";
import { getAutomation } from "../lib/learning/automation";
import { getBrand } from "../lib/content/brand";
import { paused } from "../lib/content/drafts";

let db: Database | undefined;
afterEach(async () => {
  await db?.close();
  db = undefined;
});
const automation = {
  accountId: "buffer:test",
  autoPublish: false,
  dailyGeneration: false,
  formats: ["reel"],
};
type JsonHandlers = {
  serializers: Record<number, (value: unknown) => string>;
  parsers: Record<number, (text: string) => unknown>;
};
function handlers(client: ReturnType<typeof postgres>) {
  return client.options as unknown as JsonHandlers;
}

describe("external Postgres JSON contract", () => {
  it("reproduces the production double-encoding with Postgres.js and round-trips JSON text using the corrected wire serializer", async () => {
    db = await connect("pglite:");
    const oldClient = postgres("postgres://fixture@localhost/unused", {
      max: 1,
    });
    const fixedClient = postgres("postgres://fixture@localhost/unused", {
      max: 1,
      types: postgresJsonTypes,
    });
    try {
      const json = JSON.stringify(automation);
      const oldWire = handlers(oldClient).serializers[3802](json);
      const [broken] = await db.query<{ kind: string; value: unknown }>(
        "SELECT jsonb_typeof($1::jsonb) AS kind,$1::jsonb AS value",
        [oldWire],
      );
      expect(broken.kind).toBe("string");
      expect(broken.value).toBe(json);
      for (const oid of [114, 3802]) {
        for (const value of [
          automation,
          ["asset-1", "asset-2"],
          true,
          false,
          null,
        ]) {
          const wire = handlers(fixedClient).serializers[oid](
            JSON.stringify(value),
          );
          const [stored] = await db.query<{ value: unknown }>(
            "SELECT $1::jsonb AS value",
            [wire],
          );
          expect(stored.value).toEqual(value);
          expect(handlers(fixedClient).parsers[oid](wire)).toEqual(value);
        }
        expect(
          JSON.parse(handlers(fixedClient).serializers[oid](automation)),
        ).toEqual(automation);
      }
    } finally {
      await oldClient.end();
      await fixedClient.end();
    }
  });

  it("repairs existing settings and document columns without resetting valid preferences or textual settings", async () => {
    db = await connect("pglite:");
    const real = db;
    const fixture: Database = {
      ...real,
      transaction: (fn) =>
        real.transaction((tx) =>
          fn({
            ...tx,
            exec: async (sql) => {
              if (sql.includes("CREATE FUNCTION pg_temp.unwrap_studio_json")) {
                // Seed the actual wire representation immediately before the repair migration.
                await tx.query(
                  "INSERT INTO settings(key,value) VALUES('automation',$1::jsonb),('paused',$2::jsonb),('worker_heartbeat',$3::jsonb),('custom_label',$4::jsonb)",
                  [
                    JSON.stringify(JSON.stringify(automation)),
                    JSON.stringify("true"),
                    JSON.stringify("2026-11-10T13:00:00Z"),
                    JSON.stringify("123"),
                  ],
                );
                await tx.query(
                  "UPDATE settings SET value=$1::jsonb WHERE key='brand'",
                  [
                    JSON.stringify(
                      JSON.stringify({
                        niche: "Owner chosen niche",
                        audience: "An audience selected by the owner",
                        language: "Hindi",
                        timezone: "Asia/Kolkata",
                        pillars: ["Owner pillar"],
                        tone: "Owner edited tone",
                        captionLanguage: "English",
                        subtitleLanguage: "Mixed",
                      }),
                    ),
                  ],
                );
                await tx.query(
                  "INSERT INTO accounts(id,username,mode,capabilities,scopes) VALUES('fixture-account','fixture','live',$1::jsonb,$2::jsonb)",
                  [
                    JSON.stringify(JSON.stringify({ custom: true })),
                    JSON.stringify(JSON.stringify(["scope"])),
                  ],
                );
                await tx.query(
                  "INSERT INTO drafts(id,topic,format,revision_hash,manifest,brief) VALUES('fixture-draft','Fixture','image','hash',$1::jsonb,$2::jsonb)",
                  [
                    JSON.stringify(JSON.stringify(["asset-1"])),
                    JSON.stringify(JSON.stringify({ preserved: true })),
                  ],
                );
                await tx.query(
                  "INSERT INTO audit_logs(action,detail) VALUES('fixture-malformed',$1::jsonb)",
                  [JSON.stringify("not json")],
                );
              }
              await tx.exec(sql);
            },
          }),
        ),
    };
    await migrate(fixture);
    expect(await getAutomation(real)).toEqual(automation);
    expect(await paused(real)).toBe(true);
    const profile = await getBrand(real);
    expect(profile).toMatchObject({
      niche: "Owner chosen niche",
      tone: "Owner edited tone",
      captionLanguage: "English",
    });
    const [draft] = await real.query<{ manifest: string[]; brief: object }>(
      "SELECT manifest,brief FROM drafts WHERE id='fixture-draft'",
    );
    expect(draft).toEqual({
      manifest: ["asset-1"],
      brief: { preserved: true },
    });
    const [account] = await real.query<{
      scopes: string[];
      capabilities: object;
    }>("SELECT scopes,capabilities FROM accounts");
    expect(account).toEqual({
      scopes: ["scope"],
      capabilities: { custom: true },
    });
    const text = await real.query<{ key: string; value: string }>(
      "SELECT key,value FROM settings WHERE key IN ('worker_heartbeat','custom_label') ORDER BY key",
    );
    expect(text).toEqual([
      { key: "custom_label", value: "123" },
      { key: "worker_heartbeat", value: "2026-11-10T13:00:00Z" },
    ]);
    expect(
      (
        await real.query<{ detail: string }>(
          "SELECT detail FROM audit_logs WHERE action='fixture-malformed'",
        )
      )[0].detail,
    ).toBe("not json");
    await migrate(real); // Checksummed repair runs once; no new profile reset.
    expect((await getBrand(real))?.tone).toBe("Owner edited tone");
  });
});
