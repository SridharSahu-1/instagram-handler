"use client";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { produceConcept } from "@/app/ideas/produce-action";

export function RenderProduction({
  ideaId,
  accounts = [],
  waiting = false,
  queued = false,
}: {
  ideaId: string;
  accounts?: { id: string; username: string; label: string }[];
  waiting?: boolean;
  queued?: boolean;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [message, setMessage] = useState("");
  return (
    <form
      className="actions spaced"
      aria-busy={pending}
      action={(form) => {
        startTransition(async () => {
          try {
            setMessage(
              "Rendering on Vercel. You can review the result when it finishes.",
            );
            if (!queued) await produceConcept(form);
            const response = await fetch("/api/render", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ mode: "render", ideaId }),
            });
            const result = await response.json();
            if (!response.ok || result.status === "failed")
              throw new Error(
                result.error ?? "Rendering failed; check Operations.",
              );
            if (result.draftId) {
              router.push(`/drafts/${result.draftId}`);
              router.refresh();
              return;
            }
            setMessage(
              result.status === "paused"
                ? "Production is paused. Resume it in Settings first."
                : result.status === "missing"
                  ? "No queued production job was found. Refresh and check Operations."
                  : "Work is saved. Use Continue render to resume; an active job stays protected by its lease.",
            );
            router.refresh();
          } catch (error) {
            setMessage(
              error instanceof Error
                ? error.message
                : "Check Operations before retrying.",
            );
            router.refresh();
          }
        });
      }}
    >
      <input type="hidden" name="id" value={ideaId} />
      {!queued ? (
        <label>
          Publish to
          <select name="account" disabled={pending}>
            {accounts.map((a) => (
              <option key={a.id} value={a.id}>
                @{a.username} ({a.label})
              </option>
            ))}
          </select>
        </label>
      ) : null}
      <button className="button primary" disabled={pending || waiting}>
        {pending
          ? "Rendering…"
          : queued
            ? "Continue render on Vercel ↗"
            : "Render selected concept ↗"}
      </button>
      {waiting ? (
        <small>
          Add and review every matching visual above to enable rendering.
        </small>
      ) : null}
      <small>The finished media will need your final approval.</small>
      {message ? <p role="status">{message}</p> : null}
    </form>
  );
}
