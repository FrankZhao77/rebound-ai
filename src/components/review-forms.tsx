"use client";

import { useActionState } from "react";
import { addUrgentPhrase, editExercise, saveSafetySettings } from "@/app/actions/review";
import { MOVEMENT_TAG_IDS, MOVEMENT_TAGS } from "@/lib/safety/tags";
import { SubmitButton } from "./submit-button";
import { Alert, Field, inputClass } from "./ui";

export type EditableExercise = {
  id: string;
  name: string;
  dose: string;
  minutes: number;
  level: number;
  steps: string[];
  easier: string;
  stop_when: string;
  contraindications: string[];
  movement_tags: string[];
};

export function EditExerciseForm({ exercise }: { exercise: EditableExercise }) {
  const [state, action] = useActionState(editExercise, null);
  return (
    <details className="mt-3 border-t border-line pt-3 text-sm">
      <summary className="cursor-pointer py-1 font-medium">Edit this entry</summary>
      <form action={action} className="mt-2 space-y-3">
        <input type="hidden" name="id" value={exercise.id} />
        {state?.error && <Alert tone="danger">{state.error}</Alert>}
        {state?.message && <Alert tone="info">{state.message}</Alert>}
        <Field label="Name"><input name="name" defaultValue={exercise.name} required className={inputClass} /></Field>
        <Field label="Dose"><input name="dose" defaultValue={exercise.dose} required className={inputClass} /></Field>
        <div className="grid grid-cols-2 gap-2">
          <Field label="Minutes"><input name="minutes" type="number" min={1} max={30} defaultValue={exercise.minutes} required className={inputClass} /></Field>
          <Field label="Level (1 to 3)"><input name="level" type="number" min={1} max={3} defaultValue={exercise.level} required className={inputClass} /></Field>
        </div>
        <Field label="Steps" hint="One per line"><textarea name="steps" rows={5} defaultValue={exercise.steps.join("\n")} required className={inputClass} /></Field>
        <Field label="Easier option"><textarea name="easier" rows={2} defaultValue={exercise.easier} required className={inputClass} /></Field>
        <Field label="When to stop"><textarea name="stop_when" rows={2} defaultValue={exercise.stop_when} required className={inputClass} /></Field>
        <Field label="Contraindications" hint="One per line"><textarea name="contraindications" rows={3} defaultValue={exercise.contraindications.join("\n")} required className={inputClass} /></Field>
        <fieldset>
          <legend className="font-medium">Movements it involves</legend>
          <p className="text-xs text-muted">A restriction on any of these keeps the exercise away from that user.</p>
          <div className="mt-1 grid gap-1">
            {MOVEMENT_TAG_IDS.map((tag) => (
              <label key={tag} className="flex min-h-9 items-center gap-2">
                <input type="checkbox" name="movement_tags" value={tag} defaultChecked={exercise.movement_tags.includes(tag)} className="size-4 accent-brand" />
                {MOVEMENT_TAGS[tag]}
              </label>
            ))}
          </div>
        </fieldset>
        <SubmitButton className="w-full" pendingLabel="Saving…">Save as a new version</SubmitButton>
      </form>
    </details>
  );
}

export function SafetySettingsForm({ painLimit }: { painLimit: number }) {
  const [state, action] = useActionState(saveSafetySettings, null);
  return (
    <form action={action} className="space-y-2">
      {state?.error && <Alert tone="danger">{state.error}</Alert>}
      {state?.message && <Alert tone="info">{state.message}</Alert>}
      <Field label="Default pain limit (2 to 6)" hint="Used when a user has no limit from a clinician. Pain above it raises a flag.">
        <input name="default_pain_limit" type="number" min={2} max={6} defaultValue={painLimit} required className={`${inputClass} max-w-24`} />
      </Field>
      <SubmitButton variant="secondary" className="w-full">Save pain limit</SubmitButton>
    </form>
  );
}

export function UrgentPhraseForm() {
  const [state, action] = useActionState(addUrgentPhrase, null);
  return (
    <form action={action} className="space-y-2">
      {state?.error && <Alert tone="danger">{state.error}</Alert>}
      {state?.message && <Alert tone="info">{state.message}</Alert>}
      <Field label="Add an urgent phrase" hint="Any check-in containing it gets urgent care guidance and no workout.">
        <input name="phrase" required minLength={3} maxLength={80} className={inputClass} />
      </Field>
      <SubmitButton variant="secondary" className="w-full">Add phrase</SubmitButton>
    </form>
  );
}
