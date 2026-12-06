"use server";
import { requireOwner } from "@/lib/auth/session";
import { database } from "@/lib/db";
import { uploadVisual } from "@/lib/media/visual-upload";
import { saveVisualBinding } from "@/lib/media/visual-policy";
import { revalidatePath } from "next/cache";
export type VisualFormState = { error?: string; message?: string };
export async function uploadReviewedVisual(
  _state: VisualFormState,
  form: FormData,
): Promise<VisualFormState> {
  await requireOwner();
  try {
    if (form.get("reviewed") !== "on")
      throw new Error(
        "Review this visual against the displayed statement before saving",
      );
    const db = await database();
    const file = form.get("file");
    let assetId = String(form.get("existing") ?? "");
    if (file instanceof File && file.size) {
      if (file.size > 3 * 1024 * 1024)
        throw new Error("Use a visual up to 3 MB");
      assetId = await uploadVisual(db, {
        bytes: Buffer.from(await file.arrayBuffer()),
        mime: file.type,
        provenance: String(form.get("provenance")),
        credit: String(form.get("credit")),
        sourceUrl: String(form.get("sourceUrl") ?? ""),
      });
    }
    if (!assetId)
      throw new Error("Add a photograph or clip, or select an existing source");
    await saveVisualBinding(
      db,
      String(form.get("ideaId")),
      String(form.get("key")),
      assetId,
      String(form.get("subject")),
    );
    revalidatePath("/ideas");
    return { message: "Visual saved and matched to this statement." };
  } catch (error) {
    const message = error instanceof Error ? error.message : "";
    return {
      error:
        /^(Use |Add |Select |Visual|This visual|The text|Complete |Review |Photographic|Visuals)/.test(
          message,
        )
          ? message
          : "Could not save this visual. Check its format, credit and subject, then reload if the content changed.",
    };
  }
}
