"use client";

import { useActionState } from "react";
import { extractPlan } from "@/app/actions/plan";
import { SubmitButton } from "./submit-button";
import { Alert, Field, inputClass } from "./ui";

export function PlanPasteForm() {
  const [state, action] = useActionState(extractPlan, null);
  return (
    <form action={action} className="space-y-4">
      {state?.error && <Alert tone="danger">{state.error}</Alert>}
      <Field label="Your clinician's instructions" hint="Paste them here as text. You'll check everything before it's used.">
        <textarea name="source" rows={9} required maxLength={10000} className={inputClass} />
      </Field>
      <SubmitButton className="w-full" pendingLabel="Reading your instructions…">Read instructions</SubmitButton>
    </form>
  );
}
