import nextEnv from "@next/env";
import { PGlite } from "@electric-sql/pglite";
import { writeFile, mkdir } from "node:fs/promises";
import { resolve, dirname } from "node:path";
nextEnv.loadEnvConfig(process.cwd());
const { env } = await import("../lib/env");
const url = env().DATABASE_URL;
if (!url.startsWith("pglite:"))
  throw new Error(
    "For production use pg_dump and your database provider's backup facilities",
  );
const path = resolve(
    process.argv[2] ?? `.local/backups/database-${Date.now()}.tar`,
  ),
  db = new PGlite(url.slice(7));
await db.waitReady;
try {
  const backup = await db.dumpDataDir();
  await mkdir(dirname(path), { recursive: true });
  await writeFile(path, Buffer.from(await backup.arrayBuffer()), {
    flag: "wx",
    mode: 0o600,
  });
  console.log(
    `Local encrypted-credential database snapshot written to ${path}. Back up media separately.`,
  );
} finally {
  await db.close();
}
