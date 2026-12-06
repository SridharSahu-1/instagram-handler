"use server";
import { requireOwner } from "@/lib/auth/session";
import { database } from "@/lib/db";
import { generateIdea, type Idea } from "@/lib/content/generate";
import { conceptSchema } from "@/lib/content/concepts";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { getBrand } from "@/lib/content/brand";
import {
  captionPlan,
  validateCaption,
  validateNarrationLanguage,
  reelTextSegments,
} from "@/lib/content/language";
export async function newIdea(form: FormData) {
  await requireOwner();
  const id = await generateIdea(
    await database(),
    String(form.get("topic")),
    String(form.get("format")) as Idea["format"],
  );
  revalidatePath("/ideas");
  redirect(`/ideas#${id}`);
}
export async function selectConcept(form: FormData) {
  await requireOwner();
  const db = await database();
  const id = String(form.get("id")),
    index = Number(form.get("index"));
  const [idea] = await db.query<Idea>("SELECT * FROM ideas WHERE id=$1", [id]);
  if (!idea || !Number.isInteger(index) || !idea.concepts[index])
    throw new Error("Concept not found");
  const concepts = [...idea.concepts];
  const pairs = concepts[index].subtitleSegments?.map(
    (segment, segmentIndex) => ({
      spoken: String(form.get(`spoken_${segmentIndex}`) ?? segment.spoken),
      caption: String(form.get(`subtitle_${segmentIndex}`) ?? segment.caption),
    }),
  );
  concepts[index] = conceptSchema.parse({
    ...concepts[index],
    hook: String(form.get("hook")),
    payoff: String(form.get("payoff") ?? concepts[index].payoff),
    slides: concepts[index].slides.map((slide, i) => ({
      title: String(form.get(`slide_title_${i}`) ?? slide.title),
      body: String(form.get(`slide_body_${i}`) ?? slide.body),
    })),
    caption: String(form.get("caption")),
    narration: pairs
      ? pairs.map((s) => s.spoken.trim()).join(" ")
      : String(form.get("narration")),
    ...(pairs ? { subtitleSegments: pairs } : {}),
  });
  const brand = await getBrand(db);
  if (!brand) throw new Error("Complete channel setup first");
  const writing = captionPlan(brand, idea.topic);
  validateCaption(concepts[index], writing.post);
  if (idea.format === "reel") {
    validateNarrationLanguage([concepts[index]], brand.language);
    reelTextSegments(
      concepts[index],
      writing.subtitles,
      Boolean(idea.brief.reel),
    );
  }
  if (form.get("reviewed") !== "on")
    throw new Error(
      "Review the claims and sources before selecting this concept",
    );
  const changed = await db.query(
    "UPDATE ideas SET concepts=$2::jsonb,brief=jsonb_set(brief,'{chosen}',$3::jsonb),state='concept_selected' WHERE id=$1 AND state IN ('concept_review','concept_selected') RETURNING id",
    [id, JSON.stringify(concepts), JSON.stringify(index)],
  );
  if (!changed.length)
    throw new Error("Production has started; create a new concept instead");
  await db.query(
    "INSERT INTO audit_logs(action,detail) VALUES ('concept_selected',$1::jsonb)",
    [JSON.stringify({ id, index, editorReviewed: true })],
  );
  revalidatePath("/ideas");
}
