import type { NextConfig } from "next";
const config: NextConfig = {
  output: "standalone",
  experimental: { cpus: 2, serverActions: { bodySizeLimit: "105mb" } },
  serverExternalPackages: ["@electric-sql/pglite", "postgres"],
  outputFileTracingIncludes: {
    "/api/generate": ["assets/fonts/**"],
    "/api/render": [
      "node_modules/@ffmpeg-installer/linux-x64/**",
      "node_modules/@ffprobe-installer/linux-x64/**",
      "assets/fonts/**",
    ],
  },
};
export default config;
