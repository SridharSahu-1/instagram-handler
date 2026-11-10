import postgres from "postgres";
import { readFile, mkdir, readdir } from "node:fs/promises";
import { resolve, dirname } from "node:path";
import { createHash } from "node:crypto";
import { env } from "../env";
import { postgresJsonTypes } from "./json-types";

export type Row = Record<string, unknown>;
export interface Database {
  query<T = Row>(text: string, params?: unknown[]): Promise<T[]>;
  exec(text: string): Promise<void>;
  close(): Promise<void>;
  transaction<T>(fn: (db: Database) => Promise<T>): Promise<T>;
}
export async function connect(url: string): Promise<Database> {
  if (url.startsWith("pglite:")) {
    const { PGlite } = await import("@electric-sql/pglite");
    if (url.slice(7))
      await mkdir(dirname(resolve(url.slice(7))), { recursive: true });
    const client = new PGlite(url.slice(7) || undefined);
    await client.waitReady;
    return {
      query: async <T>(text: string, params: unknown[] = []) =>
        (await client.query<T>(text, params)).rows,
      exec: async (text) => {
        await client.exec(text);
      },
      close: () => client.close(),
      transaction: (fn) =>
        client.transaction(async (tx) =>
          fn({
            query: async <T>(text: string, params: unknown[] = []) =>
              (await tx.query<T>(text, params)).rows,
            exec: async (text) => {
              await tx.exec(text);
            },
            close: async () => {},
            transaction: async () => {
              throw new Error("Nested transactions are not supported");
            },
          }),
        ),
    };
  }
  const client = postgres(url, {
    types: postgresJsonTypes,
    max: 5,
    connect_timeout: 10,
    onnotice: () => {},
  });
  return {
    query: async <T>(text: string, params: unknown[] = []) =>
      (await client.unsafe(text, params as never[])) as unknown as T[],
    exec: async (text) => {
      await client.unsafe(text);
    },
    close: () => client.end(),
    transaction: async <T>(fn: (db: Database) => Promise<T>) =>
      (await client.begin(async (tx) =>
        fn({
          query: async <U>(text: string, params: unknown[] = []) =>
            (await tx.unsafe(text, params as never[])) as unknown as U[],
          exec: async (text) => {
            await tx.unsafe(text);
          },
          close: async () => {},
          transaction: async () => {
            throw new Error("Nested transactions are not supported");
          },
        }),
      )) as T,
  };
}
export async function migrate(db: Database) {
  await db.exec(
    "CREATE TABLE IF NOT EXISTS migrations (id text PRIMARY KEY, hash text NOT NULL, applied_at timestamptz NOT NULL DEFAULT now())",
  );
  const folder = resolve(process.cwd(), "drizzle");
  for (const file of (await readdir(folder))
    .filter((f) => /^\d{4}_.+\.sql$/.test(f))
    .sort()) {
    const source = await readFile(resolve(folder, file), "utf8");
    const id = file.slice(0, 4),
      hash = createHash("sha256").update(source).digest("hex");
    await db.transaction(async (tx) => {
      // Reserve one connection and serialize migration checks across releases.
      await tx.exec("LOCK TABLE migrations IN EXCLUSIVE MODE");
      const rows = await tx.query<{ hash: string }>(
        "SELECT hash FROM migrations WHERE id=$1",
        [id],
      );
      if (rows.length) {
        if (rows[0].hash !== hash)
          throw new Error(
            "Applied migration changed; add a new migration instead",
          );
        return;
      }
      await tx.exec(source);
      await tx.query("INSERT INTO migrations(id,hash) VALUES ($1,$2)", [
        id,
        hash,
      ]);
    });
  }
}
const globalDb = globalThis as unknown as { instagramDb?: Promise<Database> };
export function database() {
  globalDb.instagramDb ??= connect(env().DATABASE_URL);
  return globalDb.instagramDb;
}
