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
  activity_level: string;
  goals: string;
  equipment: string[];
  days_per_week: number | string;
  minutes_per_session: number | string;
  current_weight_lbs: number | string | null;
  goal_weight_lbs: number | string | null;
  goal_weeks: number | string | null;
  eating_disorder: boolean;
};

const EQUIPMENT = [
  { id: "chair", label: "A sturdy chair" },
  { id: "wall", label: "Clear wall space" },
  { id: "mat", label: "An exercise mat" },
  { id: "bands", label: "Resistance bands" },
  { id: "weights", label: "Dumbbells" },
];

const ACTIVITY = [
  { id: "low", label: "Mostly inactive" },
  { id: "some", label: "Somewhat active" },
  { id: "active", label: "Active most days" },
];

export function IntakeForm({ values, showClearance, weightTrack, fromDraft }: {
  values: IntakeValues | null;
  showClearance: boolean;
  weightTrack: boolean;
  fromDraft: boolean;
}) {
  const [state, action] = useActionState(saveIntake, null);
  const shown = (state?.values as IntakeValues | undefined) ?? values;
  return (
    <form key={JSON.stringify(shown)} action={action} className="space-y-5">
      {fromDraft && <Alert tone="info"><p>We loaded the answers you saved earlier.</p></Alert>}
      {state?.error && <Alert tone="danger">{state.error}</Alert>}
      {state?.saved && <Alert tone="info">{state.saved}</Alert>}

      <fieldset className="space-y-2">
        <legend className="text-sm font-medium">Do any of these apply to you?</legend>
        {CONCERNING_CONDITIONS.map((condition) => (
          <CheckOption key={condition.id} name="concerning" value={condition.id} label={condition.label} defaultChecked={shown?.concerning.includes(condition.id)} />
        ))}
      </fieldset>

      <Field label="Anything else about your health?" hint="Past injuries, surgeries or conditions. Optional.">
        <textarea name="health_history" rows={2} maxLength={2000} defaultValue={shown?.health_history} className={inputClass} />
      </Field>

      <fieldset className="space-y-2">
        <legend className="text-sm font-medium">How active are you now?</legend>
        {ACTIVITY.map((option) => (
          <label key={option.id} className="flex min-h-11 items-center gap-3 rounded-lg border border-line bg-white px-3 py-2 text-sm">
            <input type="radio" name="activity_level" value={option.id} defaultChecked={(shown?.activity_level ?? "some") === option.id} className="size-5 accent-brand" />
            {option.label}
          </label>
        ))}
      </fieldset>
      <Field label="Tell us a little more" hint="For example: I walk 20 minutes most days.">
        <textarea name="baseline" rows={2} required maxLength={1000} defaultValue={shown?.baseline} className={inputClass} />
      </Field>
      <Field label="What's your main goal?" hint="For example: get back to hiking.">
        <textarea name="goals" rows={2} required maxLength={1000} defaultValue={shown?.goals} className={inputClass} />
      </Field>

      {weightTrack && (
        <fieldset className="space-y-3 rounded-xl border border-line bg-white p-3">
          <legend className="px-1 text-sm font-medium">Weight goal (optional)</legend>
          <p className="text-xs text-muted">Leave these blank if you&apos;d rather not share them. A realistic pace is up to 2 pounds a week.</p>
          <div className="grid grid-cols-3 gap-2">
            <Field label="Now (lbs)"><input name="current_weight_lbs" type="number" inputMode="decimal" min={50} max={1000} step="0.1" defaultValue={shown?.current_weight_lbs ?? ""} className={inputClass} /></Field>
            <Field label="Goal (lbs)"><input name="goal_weight_lbs" type="number" inputMode="decimal" min={50} max={1000} step="0.1" defaultValue={shown?.goal_weight_lbs ?? ""} className={inputClass} /></Field>
            <Field label="Weeks"><input name="goal_weeks" type="number" inputMode="numeric" min={1} max={520} defaultValue={shown?.goal_weeks ?? ""} className={inputClass} /></Field>
          </div>
          <input type="hidden" name="ed_shown" value="1" />
          <CheckOption name="eating_disorder" label="I have an eating disorder, now or in the past" defaultChecked={shown?.eating_disorder} />
        </fieldset>
      )}

      <fieldset className="space-y-2">
        <legend className="text-sm font-medium">What do you have available?</legend>
        {EQUIPMENT.map((item) => (
          <CheckOption key={item.id} name="equipment" value={item.id} label={item.label} defaultChecked={shown ? shown.equipment.includes(item.id) : item.id === "chair" || item.id === "wall"} />
        ))}
      </fieldset>

      <div className="grid grid-cols-2 gap-3">
        <Field label="Days per week">
          <input name="days_per_week" type="number" inputMode="numeric" min={1} max={7} required defaultValue={shown?.days_per_week ?? 3} className={inputClass} />
        </Field>
        <Field label="Minutes per session">
          <input name="minutes_per_session" type="number" inputMode="numeric" min={5} max={120} required defaultValue={shown?.minutes_per_session ?? 15} className={inputClass} />
        </Field>
      </div>

      {showClearance && (
        <Alert tone="caution" title="Get clinician clearance first">
          <p>Based on your answers, please talk with a clinician before you exercise with this app. We won&apos;t generate a session until you confirm they&apos;ve cleared you.</p>
          <CheckOption name="clearance" label="A clinician has cleared me to exercise" />
        </Alert>
      )}

      <SubmitButton className="w-full" name="intent" value="save">Save</SubmitButton>
      <SubmitButton className="w-full" variant="secondary" name="intent" value="draft" formNoValidate pendingLabel="Saving draft…">Save and finish later</SubmitButton>
    </form>
  );
}
