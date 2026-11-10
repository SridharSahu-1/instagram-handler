import nextEnv from "@next/env";
import { mkdir, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
nextEnv.loadEnvConfig(process.cwd());
const { renderSlide } = await import("../lib/media/images");
const brand = {
  niche: "Practical tools",
  audience: "Developers",
  language: "English",
  timezone: "UTC",
  pillars: ["Useful examples"],
  tone: "Clear",
  color: "#e7814f",
  narrator: "neutral",
  facePreference: "faceless" as const,
};
const dir = resolve(process.cwd(), ".local/samples");
await mkdir(dir, { recursive: true });
await writeFile(
  resolve(dir, "image.jpg"),
  await renderSlide({
    brand,
    slide: {
      title: "Make the example do the talking.",
      body: "Show the result. Explain one useful step. Give your audience something worth sharing.",
    },
    index: 0,
    total: 3,
    fixture: true,
  }),
);
console.log("Rendered .local/samples/image.jpg");
