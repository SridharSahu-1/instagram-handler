"use server";
import { requireOwner } from "@/lib/auth/session";
import { database } from "@/lib/db";
import { discoverIdeas, suggestionById } from "@/lib/research/discovery";
import { generateIdea, type Idea } from "@/lib/content/generate";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
export type DiscoveryActionState = { error?: string; message?: string };
export async function refreshDiscovery(
  _previous: DiscoveryActionState,
  form: FormData,
): Promise<DiscoveryActionState> {
  await requireOwner();
  try {
    const feed = await discoverIdeas(await database(), {
      mode: form.get("mode") === "demo" ? "demo" : "live",
      paidSearch: form.get("paid") === "on",
    });
    revalidatePath("/ideas");
    return {
      message: `${feed.candidates.length} ${feed.mode === "demo" ? "demo " : ""}suggestions ready.`,
    };
  } catch (error) {
    return {
      error:
        error instanceof Error ? error.message : "Discovery failed. Try again.",
    };
  }
}
export async function useSuggestion(
  _previous: DiscoveryActionState,
  form: FormData,
): Promise<DiscoveryActionState> {
  await requireOwner();
  let ideaId: string;
  try {
    const db = await database(),
      candidate = await suggestionById(db, String(form.get("candidateId")));
    ideaId = await generateIdea(
      db,
      candidate.topic,
      String(form.get("format")) as Idea["format"],
      candidate.sources.length ? candidate.sources : undefined,
      {
        hook: candidate.hook,
        angle: candidate.angle,
        score: candidate.score,
        kind: candidate.kind,
        reasons: candidate.reasons,
      },
    );
  } catch (error) {
    return {
      error:
        error instanceof Error
          ? error.message
          : "Could not develop this suggestion.",
    };
  }
  revalidatePath("/ideas");
  redirect(`/ideas#${ideaId}`);
}
