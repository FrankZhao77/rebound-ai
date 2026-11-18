"use client";

import { useActionState } from "react";
import { logExercise, swapExercise } from "@/app/actions/session";
import { SubmitButton } from "./submit-button";
import { Alert, inputClass } from "./ui";

export type LoggedEntry = { status: string; pain_score: number | null; effort: number | null; note: string | null };

const STATUS_LABELS: Record<string, string> = { done: "done", skipped: "skipped", modified: "modified", swapped: "swapped" };

function ScoreSelect({ name, label, min, value }: { name: string; label: string; min: number; value: number | null }) {
  return (
    <select name={name} aria-label={label} defaultValue={value ?? ""} className="rounded-lg border border-line bg-white px-2 py-2">
      <option value="">Not rated</option>
      {Array.from({ length: 11 - min }, (_, index) => index + min).map((score) => <option key={score} value={score}>{score}/10</option>)}
    </select>
  );
}

export function LogForm({ sessionId, itemKey, itemName, logged }: {
  sessionId: string;
  itemKey: string;
  itemName: string;
  logged: LoggedEntry | null;
}) {
  const [state, action] = useActionState(logExercise, null);
  return (
    <form action={action} className="mt-3 space-y-2 border-t border-line pt-3">
      <input type="hidden" name="session_id" value={sessionId} />
      <input type="hidden" name="item_key" value={itemKey} />
      {state?.error && <Alert tone="danger">{state.error}</Alert>}
      {logged && (
        <p className="text-sm font-medium text-brand-dark" role="status">
          Logged as {STATUS_LABELS[logged.status] ?? logged.status}
          {logged.pain_score !== null ? `, pain ${logged.pain_score}/10` : ""}
          {logged.effort !== null ? `, effort ${logged.effort}/10` : ""}
          . You can change it below.
        </p>
      )}
      <div className="grid grid-cols-2 gap-2 text-sm">
        <label className="flex flex-col gap-1">
          Pain (0 to 10)
          <ScoreSelect name="pain" label={`Pain for ${itemName}`} min={0} value={logged?.pain_score ?? null} />
        </label>
        <label className="flex flex-col gap-1">
          Effort (1 to 10)
          <ScoreSelect name="effort" label={`Effort for ${itemName}`} min={1} value={logged?.effort ?? null} />
        </label>
      </div>
      <details className="text-sm" open={Boolean(logged?.note)}>
        <summary className="cursor-pointer py-1 font-medium">Add a note</summary>
        <textarea name="note" rows={2} maxLength={500} defaultValue={logged?.note ?? ""} aria-label={`Note for ${itemName}`} className={`${inputClass} mt-1`} />
      </details>
      <div className="grid grid-cols-3 gap-2">
        <SubmitButton name="status" value="done" pendingLabel="Saving…">Done</SubmitButton>
        <SubmitButton name="status" value="modified" variant="secondary" pendingLabel="Saving…">Modified</SubmitButton>
        <SubmitButton name="status" value="skipped" variant="secondary" pendingLabel="Saving…">Skipped</SubmitButton>
      </div>
      <p className="text-xs text-muted">Choose Modified if you did the easier option or changed it.</p>
    </form>
  );
}

export function SwapForm({ sessionId, itemKey, options }: {
  sessionId: string;
  itemKey: string;
  options: { id: string; name: string; dose: string }[];
}) {
  const [state, action] = useActionState(swapExercise, null);
  return (
    <details className="mt-3 border-t border-line pt-3 text-sm">
      <summary className="cursor-pointer py-1 font-medium">Can&apos;t do this one? Swap it</summary>
      <form action={action} className="mt-2 space-y-3">
        <input type="hidden" name="session_id" value={sessionId} />
        <input type="hidden" name="item_key" value={itemKey} />
        {state?.error && <Alert tone="danger">{state.error}</Alert>}
        <fieldset className="space-y-1">
          <legend className="font-medium">Why?</legend>
          <label className="flex min-h-11 items-center gap-2"><input type="radio" name="reason" value="cant" defaultChecked className="size-5 accent-brand" /> I can&apos;t do it</label>
          <label className="flex min-h-11 items-center gap-2"><input type="radio" name="reason" value="hurt" className="size-5 accent-brand" /> It hurt</label>
        </fieldset>
        <label className="flex items-center justify-between gap-2">
          If it hurt, how much? (0 to 10)
          <ScoreSelect name="pain" label="Pain from this exercise" min={0} value={null} />
        </label>
        {options.length > 0 ? (
          <fieldset className="space-y-1">
            <legend className="font-medium">Choose an alternative</legend>
            {options.map((option, index) => (
              <label key={option.id} className="flex min-h-11 items-center gap-2">
                <input type="radio" name="replacement" value={option.id} defaultChecked={index === 0} className="size-5 accent-brand" />
                <span>{option.name} <span className="text-muted">({option.dose})</span></span>
              </label>
            ))}
          </fieldset>
        ) : (
          <p className="text-muted">No alternative fits your limits, so this exercise will just be skipped.</p>
        )}
        <SubmitButton variant="secondary" className="w-full" pendingLabel="Swapping…">{options.length > 0 ? "Swap" : "Skip it"}</SubmitButton>
      </form>
    </details>
  );
}
