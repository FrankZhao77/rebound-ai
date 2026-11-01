"use client";

import { useActionState } from "react";
import { logExercise } from "@/app/actions/session";
import { SubmitButton } from "./submit-button";
import { Alert } from "./ui";

export function LogForm({ sessionId, itemKey, itemName, logged }: {
  sessionId: string;
  itemKey: string;
  itemName: string;
  logged: { status: string; pain_score: number | null } | null;
}) {
  const [state, action] = useActionState(logExercise, null);
  return (
    <form action={action} className="mt-3 space-y-2 border-t border-line pt-3">
      <input type="hidden" name="session_id" value={sessionId} />
      <input type="hidden" name="item_key" value={itemKey} />
      {state?.error && <Alert tone="danger">{state.error}</Alert>}
      {logged && (
        <p className="text-sm font-medium text-brand-dark">
          Logged as {logged.status}{logged.pain_score !== null ? `, pain ${logged.pain_score}/10` : ""}
        </p>
      )}
      <label className="flex items-center justify-between gap-2 text-sm">
        Pain during this (optional)
        <select name="pain" aria-label={`Pain for ${itemName}`} defaultValue={logged?.pain_score ?? ""} className="rounded-lg border border-line bg-white px-2 py-2">
          <option value="">Not rated</option>
          {Array.from({ length: 11 }, (_, score) => <option key={score} value={score}>{score}/10</option>)}
        </select>
      </label>
      <div className="grid grid-cols-2 gap-2">
        <SubmitButton name="status" value="done" pendingLabel="Saving…">Done</SubmitButton>
        <SubmitButton name="status" value="skipped" variant="secondary" pendingLabel="Saving…">Skipped</SubmitButton>
      </div>
    </form>
  );
}
