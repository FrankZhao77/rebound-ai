"use client";

import { useActionState } from "react";
import { saveSchedule } from "@/app/actions/preferences";
import { SubmitButton } from "./submit-button";
import { Alert, Field, inputClass } from "./ui";

const DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

export function ScheduleForm({ choices, perDay, days, minutes, clinicianTarget }: {
  choices: number[];
  perDay: number;
  days: number[];
  minutes: number;
  clinicianTarget: number | null;
}) {
  const [state, action] = useActionState(saveSchedule, null);
  return (
    <form action={action} className="space-y-4">
      {state?.error && <Alert tone="danger">{state.error}</Alert>}
      {state?.message && <Alert tone="info">{state.message}</Alert>}
      <Field
        label="Sessions per day"
        hint={clinicianTarget !== null ? `Your clinician prescribed ${clinicianTarget} a day. You can choose fewer, but not more.` : "Up to 3 a day."}
      >
        <select name="sessions_per_day" defaultValue={perDay} className={`${inputClass} max-w-32`}>
          {choices.map((choice) => <option key={choice} value={choice}>{choice}</option>)}
        </select>
      </Field>
      <fieldset>
        <legend className="mb-1.5 text-sm font-medium">Exercise days</legend>
        <div className="flex flex-wrap gap-2">
          {DAYS.map((day, index) => (
            <label key={day} className="flex min-h-11 items-center gap-1.5 rounded-lg border border-line bg-white px-2.5 text-sm">
              <input type="checkbox" name="days" value={index} defaultChecked={days.includes(index)} className="size-4 accent-brand" />
              {day}
            </label>
          ))}
        </div>
        <p className="mt-1 text-xs text-muted">Other days show as rest days. You can still check in on them.</p>
      </fieldset>
      <Field label="Usual session length (minutes)" hint="You can still pick a different time at each check-in.">
        <input name="minutes_per_session" type="number" inputMode="numeric" min={5} max={120} required defaultValue={minutes} className={`${inputClass} max-w-32`} />
      </Field>
      <SubmitButton className="w-full">Save schedule</SubmitButton>
    </form>
  );
}
