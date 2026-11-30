"use client";

import { useActionState } from "react";
import { addCondition, saveMedication, updateCondition } from "@/app/actions/profile";
import { CONCERNING_CONDITIONS, EATING_DISORDER } from "@/lib/safety/concerning";
import { SubmitButton } from "./submit-button";
import { Alert, Field, inputClass } from "./ui";

export function AddConditionForm({ weightTrack }: { weightTrack: boolean }) {
  const [state, action] = useActionState(addCondition, null);
  return (
    <form action={action} className="space-y-3">
      {state?.error && <Alert tone="danger">{state.error}</Alert>}
      {state?.message && <Alert tone="info">{state.message}</Alert>}
      <Field label="Condition">
        <select name="kind" defaultValue="other" className={inputClass}>
          <option value="other">Something else (type it below)</option>
          {CONCERNING_CONDITIONS.map((condition) => <option key={condition.id} value={condition.id}>{condition.label}</option>)}
          {weightTrack && <option value={EATING_DISORDER.id}>{EATING_DISORDER.label}</option>}
        </select>
      </Field>
      <Field label="Name" hint="Only needed for something else.">
        <input name="name" maxLength={120} className={inputClass} />
      </Field>
      <Field label="Since (optional)"><input name="since" type="date" className={`${inputClass} max-w-48`} /></Field>
      <Field label="Note (optional)"><textarea name="note" rows={2} maxLength={500} className={inputClass} /></Field>
      <SubmitButton variant="secondary" className="w-full" pendingLabel="Adding…">Add condition</SubmitButton>
    </form>
  );
}

export function EditConditionForm({ condition }: { condition: { id: string; kind: string | null; name: string; since: string | null; note: string | null } }) {
  const [state, action] = useActionState(updateCondition, null);
  return (
    <form action={action} className="mt-2 space-y-3">
      <input type="hidden" name="id" value={condition.id} />
      {state?.error && <Alert tone="danger">{state.error}</Alert>}
      {state?.message && <Alert tone="info">{state.message}</Alert>}
      {condition.kind ? (
        <input type="hidden" name="name" value={condition.name} />
      ) : (
        <Field label="Name"><input name="name" required maxLength={120} defaultValue={condition.name} className={inputClass} /></Field>
      )}
      <Field label="Since (optional)"><input name="since" type="date" defaultValue={condition.since ?? ""} className={`${inputClass} max-w-48`} /></Field>
      <Field label="Note (optional)"><textarea name="note" rows={2} maxLength={500} defaultValue={condition.note ?? ""} className={inputClass} /></Field>
      <SubmitButton variant="secondary" className="w-full">Save</SubmitButton>
    </form>
  );
}

export type MedicationValues = { id: string; name: string; dose: string | null; frequency: string | null; started_on: string | null; note: string | null };

export function MedicationForm({ medication }: { medication?: MedicationValues }) {
  const [state, action] = useActionState(saveMedication, null);
  return (
    <form action={action} className="space-y-3">
      {medication && <input type="hidden" name="id" value={medication.id} />}
      {state?.error && <Alert tone="danger">{state.error}</Alert>}
      {state?.message && <Alert tone="info">{state.message}</Alert>}
      <Field label="Medication"><input name="name" required maxLength={120} defaultValue={medication?.name} className={inputClass} /></Field>
      <div className="grid grid-cols-2 gap-2">
        <Field label="Dose (optional)"><input name="dose" maxLength={80} defaultValue={medication?.dose ?? ""} placeholder="10 mg" className={inputClass} /></Field>
        <Field label="How often (optional)"><input name="frequency" maxLength={80} defaultValue={medication?.frequency ?? ""} placeholder="Once a day" className={inputClass} /></Field>
      </div>
      <Field label="Started (optional)"><input name="started_on" type="date" defaultValue={medication?.started_on ?? ""} className={`${inputClass} max-w-48`} /></Field>
      <Field label="Note (optional)"><textarea name="note" rows={2} maxLength={500} defaultValue={medication?.note ?? ""} className={inputClass} /></Field>
      <SubmitButton variant="secondary" className="w-full" pendingLabel="Saving…">{medication ? "Save" : "Add medication"}</SubmitButton>
    </form>
  );
}
