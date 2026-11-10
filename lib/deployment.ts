export function deploymentIssues(
  source: Record<string, string | undefined> = process.env,
): string[] {
  if (source.NODE_ENV !== "production" && source.VERCEL !== "1") return [];
  const issues: string[] = [];
  const required = {
    SESSION_SECRET: "Session secret",
    TOKEN_ENCRYPTION_KEY: "Token-encryption key",
    OWNER_PASSWORD: "Owner password",
    S3_ENDPOINT: "Storage endpoint",
    S3_BUCKET: "Private media bucket",
    S3_ACCESS_KEY: "Storage access key",
    S3_SECRET_KEY: "Storage secret key",
  };
  for (const [key, label] of Object.entries(required))
    if (!source[key] || source[key]!.includes("replace-with"))
      issues.push(label);
  if (source.SESSION_SECRET && source.SESSION_SECRET.length < 32)
    issues.push("Session secret must have at least 32 characters");
  if (source.TOKEN_ENCRYPTION_KEY && source.TOKEN_ENCRYPTION_KEY.length < 32)
    issues.push("Token-encryption key must have at least 32 characters");
  if (
    source.OWNER_PASSWORD &&
    (source.OWNER_PASSWORD.length < 12 ||
      source.OWNER_PASSWORD === "local-instagram-studio")
  )
    issues.push(
      "Set a strong owner password distinct from the local demo password",
    );
  if (
    !source.DATABASE_URL ||
    !/^postgres(?:ql)?:\/\//.test(source.DATABASE_URL)
  )
    issues.push("External Postgres database");
  if (!source.APP_URL?.startsWith("https://"))
    issues.push("Public HTTPS app URL");
  if (source.PROVIDER_MODE !== "live")
    issues.push(
      "Live provider mode (paid generation remains separately gated by keys and budgets)",
    );
  if (source.MEDIA_STORAGE !== "s3")
    issues.push("Durable S3-compatible media storage");
  return issues;
}
