"use client";

import { useActionState } from "react";
import { createRoutine, renameRoutine } from "@/app/actions/routines";
import { SubmitButton } from "./submit-button";
import { Alert, Field, inputClass } from "./ui";

export function CreateRoutineForm({ exercises }: { exercises: { id: string; name: string; dose: string; minutes: number }[] }) {
  const [state, action] = useActionState(createRoutine, null);
  return (
    <form action={action} className="space-y-3">
      {state?.error && <Alert tone="danger">{state.error}</Alert>}
      {state?.message && <Alert tone="info">{state.message}</Alert>}
      <Field label="Routine name"><input name="name" required maxLength={60} placeholder="Morning stretch" className={inputClass} /></Field>
      <fieldset className="space-y-1.5">
        <legend className="text-sm font-medium">Exercises</legend>
        <p className="text-xs text-muted">Pick up to 12. They run in the order shown, and you can reorder them after saving.</p>
        {exercises.length === 0 && <p className="text-sm text-muted">No exercises are available to you right now.</p>}
        {exercises.map((exercise) => (
          <label key={exercise.id} className="flex min-h-11 items-center gap-3 rounded-lg border border-line bg-white px-3 py-2 text-sm">
            <input type="checkbox" name="exercise_ids" value={exercise.id} className="size-5 shrink-0 accent-brand" />
            <span>{exercise.name} <span className="text-muted">({exercise.dose}, {exercise.minutes} min)</span></span>
          </label>
        ))}
      </fieldset>
      <SubmitButton className="w-full" pendingLabel="Saving…">Save routine</SubmitButton>
    </form>
  );
}

export function RenameRoutineForm({ id, name }: { id: string; name: string }) {
  const [state, action] = useActionState(renameRoutine, null);
  return (
    <form action={action} className="space-y-2">
      <input type="hidden" name="id" value={id} />
      {state?.error && <Alert tone="danger">{state.error}</Alert>}
      {state?.message && <Alert tone="info">{state.message}</Alert>}
      <Field label="Name"><input name="name" required maxLength={60} defaultValue={name} className={inputClass} /></Field>
      <SubmitButton variant="secondary" className="w-full">Rename</SubmitButton>
    </form>
  );
}
