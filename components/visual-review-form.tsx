"use client";
import { useActionState, type ReactNode } from "react";
import {
  uploadReviewedVisual,
  type VisualFormState,
} from "@/app/ideas/visual-actions";
const initial: VisualFormState = {};
export function VisualReviewForm({ children }: { children: ReactNode }) {
  const [state, action, pending] = useActionState(
    uploadReviewedVisual,
    initial,
  );
  return (
    <form action={action} className="stack">
      {children}
      {state.error ? (
        <p role="alert" className="error">
          {state.error}
        </p>
      ) : null}
      {state.message ? <p role="status">{state.message}</p> : null}
      <button className="button secondary" disabled={pending}>
        {pending ? "Saving visual…" : "Save reviewed visual"}
      </button>
    </form>
  );
}
