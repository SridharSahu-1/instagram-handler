import { z } from "zod";
import type { Database } from "../db";
export const brandSchema = z.object({
  niche: z.string().trim().min(3).max(180),
  audience: z.string().trim().min(5).max(400),
  language: z.string().trim().min(2).max(40),
  captionLanguage: z
    .enum(["Original", "English", "Romanized Hindi", "Mixed"])
    .optional(),
  subtitleLanguage: z
    .enum(["Original", "English", "Romanized Hindi", "Mixed"])
    .optional(),
  timezone: z.string().refine((v) => {
    try {
      new Intl.DateTimeFormat("en", { timeZone: v });
      return true;
    } catch {
      return false;
    }
  }, "Choose a valid IANA timezone"),
  pillars: z.array(z.string().trim().min(2).max(100)).min(1).max(5),
  tone: z.string().max(300).default("Clear, useful, specific"),
  color: z
    .string()
    .regex(/^#[a-fA-F0-9]{6}$/)
    .default("#e7814f"),
  narrator: z.string().max(80).default("neutral"),
  facePreference: z.enum(["faceless", "owner-provided"]).default("faceless"),
});
export type Brand = z.infer<typeof brandSchema>;
export async function getBrand(db: Database): Promise<Brand | null> {
  const [row] = await db.query<{ value: Brand }>(
    "SELECT value FROM settings WHERE key='brand'",
  );
  return row ? brandSchema.parse(row.value) : null;
}
export async function saveBrand(db: Database, value: unknown) {
  const brand = brandSchema.parse(value);
  await db.query(
    "INSERT INTO settings(key,value) VALUES('brand',$1::jsonb) ON CONFLICT(key) DO UPDATE SET value=excluded.value,updated_at=now()",
    [JSON.stringify(brand)],
  );
  return brand;
}
