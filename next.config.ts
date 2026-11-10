import type { NextConfig } from "next";
const config: NextConfig = {
  output: "standalone",
  experimental: { cpus: 2, serverActions: { bodySizeLimit: "105mb" } },
  serverExternalPackages: ["@electric-sql/pglite", "postgres"],
};
export default config;
