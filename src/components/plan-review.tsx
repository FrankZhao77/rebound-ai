"use client";

import { useActionState, useState } from "react";
import { confirmPlan } from "@/app/actions/plan";
import { PLAN_ITEM_KINDS, PLAN_KIND_LABELS, type PlanItem } from "@/lib/plan/types";
import { MOVEMENT_TAG_IDS, MOVEMENT_TAGS } from "@/lib/safety/tags";
import { SubmitButton } from "./submit-button";
import { Alert, buttonClass, inputClass } from "./ui";

function numberOrNull(value: string): number | null {
  return value === "" ? null : Number(value);
}

function SourceLine({ item }: { item: PlanItem }) {
  if (item.source_quote) return <blockquote className="border-l-2 border-line pl-2 text-xs text-muted">&ldquo;{item.source_quote}&rdquo;</blockquote>;
  if (item.unclear) return <p className="text-xs text-caution">We couldn&apos;t find this in the text you pasted. Please check it.</p>;
  return <p className="text-xs text-muted">You added this.</p>;
}

export function PlanReview({ planId, initialItems }: { planId: string; initialItems: PlanItem[] }) {
  const [items, setItems] = useState(initialItems);
  const [state, action] = useActionState(confirmPlan, null);

  const patch = (id: string, changes: Partial<PlanItem>) =>
    setItems((current) => current.map((item) => (item.id === id ? { ...item, ...changes } : item)));

  const addItem = () =>
    setItems((current) => [
      ...current,
      { id: crypto.randomUUID(), kind: "restriction", text: "", source_quote: "", unclear: false, blocked_tags: [], per_week: null, per_day: null, pain_limit: null, dose: null, date: null },
    ]);

  return (
    <form action={action} className="space-y-4">
      <input type="hidden" name="plan_id" value={planId} />
      <input type="hidden" name="items" value={JSON.stringify(items)} />
      {state?.error && <Alert tone="danger">{state.error}</Alert>}

      {items.map((item) => (
        <div key={item.id} className="space-y-3 rounded-xl border border-line bg-white p-4" data-testid="plan-item">
          <div className="flex items-center justify-between gap-2">
            <select aria-label="Item type" value={item.kind} onChange={(event) => patch(item.id, { kind: event.target.value as PlanItem["kind"] })} className="rounded-lg border border-line bg-white px-2 py-1.5 text-sm font-medium">
              {PLAN_ITEM_KINDS.map((kind) => <option key={kind} value={kind}>{PLAN_KIND_LABELS[kind]}</option>)}
            </select>
            <button type="button" onClick={() => setItems((current) => current.filter((other) => other.id !== item.id))} className="min-h-11 px-2 text-sm text-danger underline">Remove</button>
          </div>

          {item.unclear && <p className="rounded-lg bg-caution-soft px-2 py-1 text-xs font-medium text-caution">Unclear. We&apos;ll use the more cautious reading.{item.kind === "restriction" && " The app won't add exercises beyond your clinician's. If you have clearer wording, remove this and add it as a new item."}</p>}
          <textarea aria-label="Item text" rows={2} value={item.text} onChange={(event) => patch(item.id, { text: event.target.value })} className={inputClass} />
          <SourceLine item={item} />

          {item.kind === "restriction" && (
            <details open={item.blocked_tags.length === 0}>
              <summary className="cursor-pointer text-sm font-medium">Movements this rules out ({item.blocked_tags.length})</summary>
              {item.blocked_tags.length === 0 && <p className="mt-1 text-xs text-caution">With none selected, the app won&apos;t add any exercises beyond your clinician&apos;s.</p>}
              <div className="mt-2 grid gap-1.5">
                {MOVEMENT_TAG_IDS.map((tag) => (
                  <label key={tag} className="flex min-h-9 items-center gap-2 text-sm">
                    <input
                      type="checkbox"
                      className="size-4 shrink-0 accent-brand"
                      checked={item.blocked_tags.includes(tag)}
                      onChange={(event) => patch(item.id, { blocked_tags: event.target.checked ? [...item.blocked_tags, tag] : item.blocked_tags.filter((other) => other !== tag) })}
                    />
                    {MOVEMENT_TAGS[tag]}
                  </label>
                ))}
              </div>
            </details>
          )}

          {item.kind === "date" && (
            <label className="flex items-center gap-2 text-sm">
              Date
              <input type="date" value={item.date ?? ""} onChange={(event) => patch(item.id, { date: event.target.value || null })} className={`${inputClass} max-w-44`} />
            </label>
          )}

          {item.kind === "pain_limit" && (
            <label className="flex items-center gap-2 text-sm">
              Highest allowed pain (0 to 10)
              <input type="number" min={0} max={10} value={item.pain_limit ?? ""} onChange={(event) => patch(item.id, { pain_limit: numberOrNull(event.target.value) })} className={`${inputClass} max-w-20`} />
            </label>
          )}

          {(item.kind === "prescribed_exercise" || item.kind === "frequency") && (
            <div className="grid grid-cols-2 gap-2">
              <label className="flex items-center gap-2 text-sm">
                Times per day
                <input type="number" min={1} max={10} value={item.per_day ?? ""} onChange={(event) => patch(item.id, { per_day: numberOrNull(event.target.value) })} className={`${inputClass} max-w-20`} />
              </label>
              <label className="flex items-center gap-2 text-sm">
                Times per week
                <input type="number" min={1} max={70} value={item.per_week ?? ""} onChange={(event) => patch(item.id, { per_week: numberOrNull(event.target.value) })} className={`${inputClass} max-w-20`} />
              </label>
            </div>
          )}

          {item.kind === "prescribed_exercise" && (
            <label className="block text-sm">
              Sets, reps or time
              <input value={item.dose ?? ""} onChange={(event) => patch(item.id, { dose: event.target.value || null })} className={`${inputClass} mt-1`} />
            </label>
          )}
        </div>
      ))}

      <button type="button" onClick={addItem} className={`${buttonClass.secondary} w-full`}>Add an item</button>
      <p className="text-xs text-muted">Nothing here affects your sessions until you confirm it.</p>
      <SubmitButton className="w-full" pendingLabel="Confirming…">Confirm this plan</SubmitButton>
    </form>
  );
}
