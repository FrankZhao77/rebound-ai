"use client";

import Link from "next/link";
import { useActionState, useEffect, useState } from "react";
import { useFormStatus } from "react-dom";
import { submitCheckin, type CheckinResult } from "@/app/actions/checkin";
import { Alert, buttonClass, Field, inputClass } from "./ui";

const PROGRESS_STEPS = ["Checking for safety concerns…", "Reading your check-in…", "Choosing exercises…", "Checking them against your limits…"];

function SubmitWithProgress() {
  const { pending } = useFormStatus();
  const [step, setStep] = useState(0);

  useEffect(() => {
    if (!pending) return;
    setStep(0);
    const timer = setInterval(() => setStep((current) => Math.min(current + 1, PROGRESS_STEPS.length - 1)), 2500);
    return () => clearInterval(timer);
  }, [pending]);

  return (
    <div className="space-y-2">
      <button type="submit" disabled={pending} className={`${buttonClass.primary} w-full`}>
        {pending ? "Building your session…" : "Get today's session"}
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

const BLOCKED: Record<"needs_intake" | "needs_clearance" | "needs_plan" | "library_empty", { title: string; body: string; href?: string; link?: string }> = {
  needs_intake: { title: "Tell us about yourself first", body: "We need a few details before your first session.", href: "/intake", link: "Complete your details" },
  needs_clearance: { title: "Get clinician clearance first", body: "Your answers suggest you should talk with a clinician before you exercise with this app. No session was generated.", href: "/intake", link: "Update your clearance" },
  needs_plan: { title: "Add your clinician's instructions", body: "Rehab sessions follow your clinician's plan. No session was generated.", href: "/plan", link: "Add instructions" },
  library_empty: { title: "No exercises are approved yet", body: "A reviewer needs to approve exercises before sessions can be generated. No session was generated." },
};

function Result({ result }: { result: NonNullable<CheckinResult> }) {
  switch (result.type) {
    case "error":
      return <Alert tone="caution" title="No session this time"><p>{result.message}</p><p>Your history and logging still work.</p></Alert>;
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

export function CheckinForm() {
  const [result, action] = useActionState(submitCheckin, null);
  return (
    <div className="space-y-4">
      {result && <Result result={result} />}
      <form action={action} className="space-y-3">
        <Field label="How are you today?" hint="Mention your time, energy, soreness and any pain, in your own words.">
          <textarea
            name="body"
            rows={4}
            required
            maxLength={2000}
            placeholder="My hips feel tight after sitting, and I have 15 minutes."
            className={inputClass}
          />
        </Field>
        <SubmitWithProgress />
      </form>
    </div>
  );
}
