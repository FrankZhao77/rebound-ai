"use client";

import { useActionState } from "react";
import { saveIntake } from "@/app/actions/onboarding";
import { CONCERNING_CONDITIONS } from "@/lib/safety/concerning";
import { SubmitButton } from "./submit-button";
import { Alert, CheckOption, Field, inputClass } from "./ui";

export type IntakeValues = {
  health_history: string;
  concerning: string[];
  baseline: string;
  goals: string;
  equipment: string[];
  days_per_week: number;
  minutes_per_session: number;
};

const EQUIPMENT = [
  { id: "chair", label: "A sturdy chair" },
  { id: "wall", label: "Clear wall space" },
  { id: "mat", label: "An exercise mat" },
  { id: "bands", label: "Resistance bands" },
  { id: "weights", label: "Dumbbells" },
];

export function IntakeForm({ values, showClearance }: { values: IntakeValues | null; showClearance: boolean }) {
  const [state, action] = useActionState(saveIntake, null);
  return (
    <form action={action} className="space-y-5">
      {state?.error && <Alert tone="danger">{state.error}</Alert>}

      <fieldset className="space-y-2">
        <legend className="text-sm font-medium">Do any of these apply to you?</legend>
        {CONCERNING_CONDITIONS.map((condition) => (
          <CheckOption key={condition.id} name="concerning" value={condition.id} label={condition.label} defaultChecked={values?.concerning.includes(condition.id)} />
        ))}
      </fieldset>

      <Field label="Anything else about your health?" hint="Past injuries, surgeries or conditions. Optional.">
        <textarea name="health_history" rows={2} maxLength={2000} defaultValue={values?.health_history} className={inputClass} />
      </Field>
      <Field label="How active are you now?" hint="For example: I walk 20 minutes most days.">
        <textarea name="baseline" rows={2} required maxLength={1000} defaultValue={values?.baseline} className={inputClass} />
      </Field>
      <Field label="What's your main goal?" hint="For example: get back to hiking.">
        <textarea name="goals" rows={2} required maxLength={1000} defaultValue={values?.goals} className={inputClass} />
      </Field>

      <fieldset className="space-y-2">
        <legend className="text-sm font-medium">What do you have available?</legend>
        {EQUIPMENT.map((item) => (
          <CheckOption key={item.id} name="equipment" value={item.id} label={item.label} defaultChecked={values ? values.equipment.includes(item.id) : item.id === "chair" || item.id === "wall"} />
        ))}
      </fieldset>

      <div className="grid grid-cols-2 gap-3">
        <Field label="Days per week">
          <input name="days_per_week" type="number" inputMode="numeric" min={1} max={7} required defaultValue={values?.days_per_week ?? 3} className={inputClass} />
        </Field>
        <Field label="Minutes per session">
          <input name="minutes_per_session" type="number" inputMode="numeric" min={5} max={120} required defaultValue={values?.minutes_per_session ?? 15} className={inputClass} />
        </Field>
      </div>

      {showClearance && (
        <Alert tone="caution" title="Get clinician clearance first">
          <p>Based on your answers, please talk with a clinician before you exercise with this app. We won&apos;t generate a session until you confirm they&apos;ve cleared you.</p>
          <CheckOption name="clearance" label="A clinician has cleared me to exercise" />
        </Alert>
      )}

      <SubmitButton className="w-full">Save</SubmitButton>
    </form>
  );
}
