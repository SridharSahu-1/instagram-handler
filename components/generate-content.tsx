"use client";
import { useRef, useState, useTransition } from "react";
import { minReelSeconds, maxReelSeconds } from "@/lib/content/reel-options";
import { useRouter } from "next/navigation";
export type GenerationAccount = { id: string; username: string };
export function GenerateContent({
  accounts,
  topic,
  format = "reel",
  candidateId,
  ideaId,
  jobId: initialJobId,
}: {
  accounts: GenerationAccount[];
  topic?: string;
  format?: "image" | "carousel" | "reel";
  candidateId?: string;
  ideaId?: string;
  jobId?: string;
}) {
  const router = useRouter(),
    requestId = useRef<string | null>(null);
  const [savedIdeaId, setSavedIdeaId] = useState(ideaId);
  const [jobId, setJobId] = useState(initialJobId),
    [message, setMessage] = useState(""),
    [error, setError] = useState("");
  const [selectedFormat, setSelectedFormat] = useState(format);
  const [pending, startTransition] = useTransition();
  if (!accounts.length && !jobId)
    return <p>Connect an account in Settings to generate finished content.</p>;
  return (
    <form
      className="idea-form"
      aria-busy={pending}
      onSubmit={(event) => {
        event.preventDefault();
        const form = new FormData(event.currentTarget);
        startTransition(async () => {
          setError("");
          setMessage("Researching your topic and writing the content…");
          requestId.current ??= crypto.randomUUID();
          let currentJobId = jobId,
            currentIdeaId = savedIdeaId,
            renderIdea: string | undefined;
          try {
            for (let attempt = 0; attempt < 160; attempt++) {
              const response = await fetch(
                renderIdea ? "/api/render" : "/api/generate",
                {
                  method: "POST",
                  headers: { "Content-Type": "application/json" },
                  body: JSON.stringify(
                    renderIdea
                      ? { mode: "render", ideaId: renderIdea }
                      : currentJobId
                        ? { mode: "continue", jobId: currentJobId }
                        : {
                            mode: "start",
                            requestId: requestId.current,
                            topic: topic ?? String(form.get("topic")),
                            format: ideaId
                              ? format
                              : String(form.get("format")),
                            accountId: String(form.get("account")),
                            ...(!currentIdeaId && selectedFormat === "reel"
                              ? {
                                  reel: {
                                    targetSeconds: Number(
                                      form.get("targetSeconds"),
                                    ),
                                    visualStyle: String(
                                      form.get("visualStyle"),
                                    ),
                                  },
                                }
                              : {}),
                            ...(candidateId ? { candidateId } : {}),
                            ...(currentIdeaId ? { ideaId: currentIdeaId } : {}),
                          },
                  ),
                },
              );
              const result = await response.json();
              if (result.ideaId) {
                currentIdeaId = result.ideaId;
                setSavedIdeaId(currentIdeaId);
              }
              if (result.jobId) {
                currentJobId = result.jobId;
                setJobId(result.jobId);
              }
              if (
                !response.ok ||
                result.status === "failed" ||
                result.status === "paused"
              ) {
                if (result.status === "failed") {
                  requestId.current = null;
                  setJobId(undefined);
                }
                throw new Error(
                  result.error ??
                    (result.status === "paused"
                      ? "Generation is paused. Resume it in Settings."
                      : "Generation failed; check Operations."),
                );
              }
              if (result.draftId) {
                router.push(`/drafts/${result.draftId}`);
                router.refresh();
                return;
              }
              if (result.readyToRender) renderIdea = result.ideaId;
              setMessage(
                renderIdea
                  ? "Rendering visuals, natural narration and captions…"
                  : (result.message ?? "Generating your content…"),
              );
              await new Promise((resolve) =>
                setTimeout(
                  resolve,
                  Math.min(
                    65000,
                    Math.max(
                      typeof result.retryAfterMs === "number"
                        ? result.retryAfterMs
                        : 0,
                      result.status === "running" ? 5000 : 300,
                    ),
                  ),
                ),
              );
            }
            throw new Error(
              "Work is saved. Click Continue generation to resume.",
            );
          } catch (e) {
            setMessage("");
            setError(
              e instanceof Error
                ? e.message
                : "Work is saved. Try Continue generation.",
            );
          }
        });
      }}
    >
      {topic ? (
        <input type="hidden" name="topic" value={topic} />
      ) : (
        <label>
          Your next topic
          <input
            name="topic"
            required
            maxLength={180}
            placeholder="What should your audience learn?"
            disabled={pending}
            onChange={() => {
              setSavedIdeaId(undefined);
              requestId.current = null;
              setJobId(undefined);
            }}
          />
        </label>
      )}
      {!ideaId ? (
        <label>
          Format
          <select
            name="format"
            aria-label="Format"
            value={selectedFormat}
            disabled={pending}
            onChange={(event) => {
              setSelectedFormat(event.currentTarget.value as typeof format);
              if (!ideaId) {
                setSavedIdeaId(undefined);
                requestId.current = null;
                setJobId(undefined);
              }
            }}
          >
            <option value="reel">Reel</option>
            <option value="carousel">Carousel</option>
            <option value="image">Image</option>
          </select>
        </label>
      ) : null}
      {!savedIdeaId && !jobId && selectedFormat === "reel" ? (
        <>
          <label>
            Target length (seconds)
            <input
              name="targetSeconds"
              type="number"
              min={minReelSeconds}
              max={maxReelSeconds}
              step={1}
              defaultValue={30}
              onChange={() => {
                requestId.current = null;
              }}
              required
              disabled={pending}
            />
          </label>
          <label>
            Reel visuals
            <select
              name="visualStyle"
              defaultValue="footage"
              onChange={() => {
                requestId.current = null;
              }}
              disabled={pending}
            >
              <option value="footage">
                Licensed moving footage (no generated video)
              </option>
              <option value="animated_cat">
                Original 2D animated cat story
              </option>
              <option value="photographic">
                Photographs and explanatory diagrams
              </option>
            </select>
          </label>
        </>
      ) : null}
      {!jobId ? (
        <label>
          Account
          <select name="account" aria-label="Account" disabled={pending}>
            {accounts.map((a) => (
              <option key={a.id} value={a.id}>
                @{a.username}
              </option>
            ))}
          </select>
        </label>
      ) : null}
      <button className="button primary" disabled={pending}>
        {pending
          ? "Generating…"
          : jobId
            ? "Continue generation ↗"
            : "Generate automatically ↗"}
      </button>
      <small>
        Footage scenes must match the narration and pass checks for watermarks
        and embedded text; unmatched scenes stop generation. Automated checks
        can miss things, so review the finished video. Reel length follows the
        natural narration and may differ from the target.
      </small>
      {message ? <p role="status">{message}</p> : null}
      {error ? (
        <p role="alert" className="error">
          {error}
        </p>
      ) : null}
    </form>
  );
}
