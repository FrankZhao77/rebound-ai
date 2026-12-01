"use client";

import Link from "next/link";
import { useActionState, useEffect, useState } from "react";
import { useFormStatus } from "react-dom";
import { submitCheckin, type CheckinResult } from "@/app/actions/checkin";
import { SubmitButton } from "./submit-button";
import { Alert, buttonClass, Field, inputClass } from "./ui";

const PROGRESS_STEPS = ["Checking for safety concerns…", "Reading your check-in…", "Choosing exercises…", "Checking them against your limits…"];

function SubmitWithProgress({ label }: { label: string }) {
  const { pending } = useFormStatus();
  const [step, setStep] = useState(0);

  useEffect(() => {
    if (!pending) return;
    setStep(0);
    const timer = setInterval(() => setStep((current) => Math.min(current + 1, PROGRESS_STEPS.length - 1)), 2000);
    return () => clearInterval(timer);
  }, [pending]);

  return (
    <div className="space-y-2">
      <button type="submit" name="mode" value="coach" disabled={pending} className={`${buttonClass.primary} w-full`}>
        {pending ? "Building your session…" : label}
      </button>
      {pending && (
        <div role="status" className="flex items-center gap-2 text-sm text-muted">
          <span aria-hidden className="size-4 animate-spin rounded-full border-2 border-line border-t-brand" />
          {PROGRESS_STEPS[step]}
        </div>
      )}
    </div>
  );
}

function Chips<T extends string | number>({ label, options, value, onChange, highlight }: {
  label: string;
  options: { value: T; label: string }[];
  value: T | null;
  onChange: (value: T | null) => void;
  highlight?: boolean;
}) {
  return (
    <fieldset className={highlight ? "rounded-xl border-2 border-caution/50 bg-caution-soft p-2" : undefined}>
      <legend className="mb-1.5 text-sm font-medium">{label}</legend>
      <div className="flex flex-wrap gap-2">
        {options.map((option) => (
          <button
            key={option.value}
            type="button"
            aria-pressed={value === option.value}
            onClick={() => onChange(value === option.value ? null : option.value)}
            className={`min-h-11 min-w-11 rounded-full border px-3 text-sm font-medium ${value === option.value ? "border-brand bg-brand text-white" : "border-line bg-white text-ink"}`}
          >
            {option.label}
          </button>
        ))}
      </div>
    </fieldset>
  );
}

const BLOCKED: Record<"needs_intake" | "needs_clearance" | "needs_plan" | "library_empty" | "all_hidden", { title: string; body: string; href?: string; link?: string }> = {
  needs_intake: { title: "Tell us about yourself first", body: "We need a few details before your first session.", href: "/intake", link: "Complete your details" },
  needs_clearance: { title: "Get clinician clearance first", body: "Your answers suggest you should talk with a clinician before you exercise with this app. No session was generated.", href: "/intake", link: "Update your clearance" },
  needs_plan: { title: "Add your clinician's instructions", body: "Rehab sessions follow your clinician's plan. No session was generated.", href: "/plan", link: "Add instructions" },
  library_empty: { title: "No exercises are approved yet", body: "A reviewer needs to approve exercises before sessions can be generated. No session was generated." },
  all_hidden: { title: "Your hidden exercises leave nothing that fits", body: "Every exercise that fits today is one you chose to hide, so no session was generated. Unhide a few to get a session.", href: "/exercises", link: "Manage your exercises" },
};

function Result({ result }: { result: NonNullable<CheckinResult> }) {
  switch (result.type) {
    case "error":
      return <Alert tone="caution" title="No session this time"><p>{result.message}</p><p>Your history and logging still work.</p></Alert>;
    case "ai_failed":
      return (
        <Alert tone="caution" title="The coach is unavailable">
          <p>{result.message}</p>
          <p>You can still use a pre-reviewed routine. It&apos;s checked against your limits like any session.</p>
          <div className="grid gap-2 pt-1">
            {result.routines.map((routine) => (
              <SubmitButton key={routine.id} name="mode" value={`routine:${routine.id}`} variant="secondary" className="w-full" pendingLabel="Building…">{routine.name}</SubmitButton>
            ))}
            {result.canRepeat && <SubmitButton name="mode" value="repeat" variant="secondary" className="w-full" pendingLabel="Building…">Repeat my last session</SubmitButton>}
          </div>
        </Alert>
      );
    case "followup":
      return (
        <Alert tone="info" title="One quick question">
          <p>
            {result.missing.length === 2
              ? "How much time do you have, and do you have any pain right now?"
              : result.missing[0] === "minutes" ? "How much time do you have today?" : "Do you have any pain right now?"}
          </p>
          <p>Answer below, or just tap the button again to go on without it.</p>
        </Alert>
      );
    case "urgent":
      return (
        <Alert tone="danger" title="Please get medical help now">
          <p>What you described may need urgent care, so we didn&apos;t create a workout. <strong>Call 911 or your local emergency number</strong>, or go to the nearest emergency room.</p>
          {result.crisisLine && <p>If you&apos;re thinking about hurting yourself, call or text <strong>988</strong> in the US to reach someone right now.</p>}
          {result.labels.length > 0 && <p>This came up because of: {result.labels.join(", ").toLowerCase()}.</p>}
          <p>If you mentioned this by mistake, you can check in again without it.</p>
        </Alert>
      );
    case "pain":
      return (
        <Alert tone="danger" title="Stop for today">
          <p>You reported pain of {result.score}/10, which is above your limit of {result.limit}/10{result.fromClinician ? " from your clinician" : ""}. We didn&apos;t create a session.</p>
          <p>Please contact your clinician. This has been saved to your history.</p>
        </Alert>
      );
    case "scope":
      return (
        <Alert tone="info" title="That's one for your clinician">
          {result.replies.map((reply) => <p key={reply}>{reply}</p>)}
          <p>No session was generated. To get one, check in again with just how you feel and how much time you have.</p>
        </Alert>
      );
    case "blocked": {
      const blocked = BLOCKED[result.reason];
      return (
        <Alert tone="caution" title={blocked.title}>
          <p>{blocked.body}</p>
          {blocked.href && <Link href={blocked.href} className="font-semibold underline">{blocked.link}</Link>}
        </Alert>
      );
    }
    case "no_session":
      return result.metNames.length > 0 ? (
        <Alert tone="info" title="You've met this week's plan">
          <p>You&apos;ve done {result.metNames.join(", ")} as often as your clinician prescribed this week, so nothing more is due today.</p>
        </Alert>
      ) : (
        <Alert tone="caution" title="We can't build a safe session today">
          <p>None of the approved exercises fit your restrictions and the time and equipment you have. We won&apos;t show you one that doesn&apos;t.</p>
        </Alert>
      );
  }
}

const TIME_OPTIONS = [5, 10, 15, 20, 30, 45].map((minutes) => ({ value: minutes, label: `${minutes} min` }));
const ENERGY_OPTIONS = [{ value: "low", label: "Low" }, { value: "ok", label: "Okay" }, { value: "high", label: "High" }] as const;
const SORENESS_OPTIONS = [{ value: "none", label: "None" }, { value: "mild", label: "Mild" }, { value: "moderate", label: "Moderate" }, { value: "high", label: "High" }] as const;
const PAIN_OPTIONS = Array.from({ length: 11 }, (_, score) => ({ value: score, label: String(score) }));

export function CheckinForm({ routines = [] }: { routines?: { id: string; name: string }[] }) {
  const [result, action] = useActionState(submitCheckin, null);
  const [text, setText] = useState("");
  const [minutes, setMinutes] = useState<number | null>(null);
  const [energy, setEnergy] = useState<string | null>(null);
  const [soreness, setSoreness] = useState<string | null>(null);
  const [pain, setPain] = useState<number | null>(null);
  const [keepEasy, setKeepEasy] = useState(false);
  const followup = result?.type === "followup" ? result.missing : [];

  return (
    <div className="space-y-4">
      <div aria-live="polite">{result && result.type !== "ai_failed" && <Result result={result} />}</div>
      <form action={action} className="space-y-4">
        <input type="hidden" name="minutes" value={minutes ?? ""} />
        <input type="hidden" name="energy" value={energy ?? ""} />
        <input type="hidden" name="soreness" value={soreness ?? ""} />
        <input type="hidden" name="pain" value={pain ?? ""} />
        <input type="hidden" name="keep_easy" value={keepEasy ? "on" : ""} />
        <input type="hidden" name="followup_asked" value={followup.length > 0 || result?.type === "ai_failed" ? "1" : ""} />
        {result?.type === "ai_failed" && <Result result={result} />}

        <Chips label="How much time do you have?" options={TIME_OPTIONS} value={minutes} onChange={setMinutes} highlight={followup.includes("minutes")} />
        <Chips label="Energy" options={[...ENERGY_OPTIONS]} value={energy} onChange={setEnergy} />
        <Chips label="Soreness" options={[...SORENESS_OPTIONS]} value={soreness} onChange={setSoreness} />
        <Chips label="Pain right now (0 is none, 10 is the worst)" options={PAIN_OPTIONS} value={pain} onChange={setPain} highlight={followup.includes("pain")} />

        <Field label="Anything else?" hint="Optional. For example: my hips feel tight after sitting.">
          <textarea name="body" rows={3} maxLength={2000} value={text} onChange={(event) => setText(event.target.value)} className={inputClass} />
        </Field>
        <label className="flex min-h-11 items-center gap-3 text-sm">
          <input type="checkbox" checked={keepEasy} onChange={(event) => setKeepEasy(event.target.checked)} className="size-5 accent-brand" />
          Keep it easy today
        </label>
        <SubmitWithProgress label={followup.length > 0 ? "Continue" : "Get today's session"} />
        {routines.length > 0 && (
          <div className="space-y-2 border-t border-line pt-4">
            <p className="text-sm font-medium">Or use one of your routines</p>
            <p className="text-xs text-muted">Your answers above are still checked for safety first.</p>
            {routines.map((routine) => (
              <SubmitButton key={routine.id} name="mode" value={`mine:${routine.id}`} variant="secondary" className="w-full" pendingLabel="Building…">
                {routine.name}
              </SubmitButton>
            ))}
          </div>
        )}
      </form>
    </div>
  );
}
