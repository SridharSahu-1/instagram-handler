import { z } from "zod";

const schema = z.object({
  NODE_ENV: z.string().default("development"),
  APP_URL: z.url().default("http://localhost:3100"),
  DATABASE_URL: z.string().default("pglite:./.local/db"),
  SESSION_SECRET: z.string().min(32),
  TOKEN_ENCRYPTION_KEY: z.string().min(32),
  OWNER_PASSWORD: z.string().min(12),
  DRY_RUN: z.enum(["0", "1"]).default("1"),
  PROVIDER_MODE: z.enum(["mock", "live"]).default("mock"),
  META_APP_ID: z.string().default(""),
  META_APP_SECRET: z.string().default(""),
  META_API_VERSION: z
    .string()
    .regex(/^v\d+\.\d+$/)
    .default("v27.0"),
  MEDIA_STORAGE: z.enum(["local", "s3"]).default("local"),
});
export type Env = z.infer<typeof schema>;
export function parseEnv(input: Record<string, string | undefined>): Env {
  const e = schema.parse(input);
  if (e.NODE_ENV === "production") {
    if (e.OWNER_PASSWORD === "local-instagram-studio")
      throw new Error("Replace the local demo password before production");
    if (e.PROVIDER_MODE === "mock" || e.DATABASE_URL.startsWith("pglite:"))
      throw new Error(
        "Production requires live providers and external Postgres",
      );
    if (new URL(e.APP_URL).protocol !== "https:")
      throw new Error("Production requires HTTPS");
    if (e.MEDIA_STORAGE !== "s3")
      throw new Error(
        "Production requires durable S3-compatible media storage",
      );
    if (
      [e.SESSION_SECRET, e.TOKEN_ENCRYPTION_KEY, e.OWNER_PASSWORD].some((v) =>
        v.includes("replace-with"),
      )
    )
      throw new Error("Replace example credentials before production");
  }
  return e;
}
export function env() {
  return parseEnv(process.env);
}
