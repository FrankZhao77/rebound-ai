"use client";

import { useActionState } from "react";
import { addFood, addWeight } from "@/app/actions/tracking";
import { SubmitButton } from "./submit-button";
import { Alert, buttonClass, Field, inputClass } from "./ui";

function today(): string {
  const now = new Date();
  return new Date(now.getTime() - now.getTimezoneOffset() * 60_000).toISOString().slice(0, 10);
}

export function WeightForm() {
  const [state, action] = useActionState(addWeight, null);
  return (
    <form action={action} className="space-y-3">
      {state?.error && <Alert tone="danger">{state.error}</Alert>}
      <div className="grid grid-cols-2 gap-2">
        <Field label="Weight (lbs)"><input name="weight_lbs" type="number" inputMode="decimal" step="0.1" min={50} max={1000} required className={inputClass} /></Field>
        <Field label="Date"><input name="logged_on" type="date" required defaultValue={today()} className={inputClass} /></Field>
      </div>
      <SubmitButton variant="secondary" className="w-full">Add weight</SubmitButton>
    </form>
  );
}

export function FoodForm() {
  const [state, action] = useActionState(addFood, null);
  return (
    <form action={action} className="space-y-3">
      {state?.error && <Alert tone="danger">{state.error}</Alert>}
      <Field label="What you ate"><input name="name" required maxLength={120} className={inputClass} /></Field>
      <div className="grid grid-cols-2 gap-2">
        <Field label="Calories (estimate)"><input name="calories" type="number" inputMode="numeric" min={0} max={5000} required className={inputClass} /></Field>
        <Field label="Date"><input name="logged_on" type="date" required defaultValue={today()} className={inputClass} /></Field>
      </div>
      <SubmitButton variant="secondary" className="w-full">Add food</SubmitButton>
    </form>
  );
}

export function PrintButton() {
  return <button type="button" onClick={() => window.print()} className={`${buttonClass.primary} w-full print:hidden`}>Print or save as PDF</button>;
}
