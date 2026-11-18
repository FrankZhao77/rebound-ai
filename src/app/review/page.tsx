import Link from "next/link";
import { notFound } from "next/navigation";
import { approveExercise, removeUrgentPhrase, withdrawExercise } from "@/app/actions/review";
import { AppShell } from "@/components/app-shell";
import { EditExerciseForm, SafetySettingsForm, UrgentPhraseForm, type EditableExercise } from "@/components/review-forms";
import { SubmitButton } from "@/components/submit-button";
import { buttonClass, Card, PageTitle } from "@/components/ui";
import { getSafetySettings, isReviewer, requireUser } from "@/lib/data/context";
import { PACING_RULE_TEXT } from "@/lib/safety/pacing";
import { URGENT_RULES } from "@/lib/safety/urgent";

const dateFormat = new Intl.DateTimeFormat("en-US", { dateStyle: "medium" });
const STATUS_ORDER: Record<string, number> = { pending: 0, approved: 1, withdrawn: 2 };

export default async function ReviewPage() {
  const { supabase } = await requireUser();
  if (!(await isReviewer(supabase))) notFound();
  const [{ data: rows }, settings, { data: phrases }] = await Promise.all([
    supabase.from("exercises").select("*").order("name"),
    getSafetySettings(supabase),
    supabase.from("urgent_phrases").select("id, phrase, added_by").order("created_at"),
  ]);
  const exercises = [...(rows ?? [])].sort((a, b) => (STATUS_ORDER[a.status] ?? 9) - (STATUS_ORDER[b.status] ?? 9));
  const pending = exercises.filter((exercise) => exercise.status === "pending").length;

  return (
    <AppShell reviewer>
      <PageTitle title="Review" intro="Only approved entries reach users. Withdrawing one removes it from future sessions at once." />
      <Link href="/review/dashboard" className={`${buttonClass.secondary} mb-4 w-full`}>Safety and cost dashboard</Link>

      <h2 className="mb-2 font-semibold">Exercise library ({exercises.length} entries, {pending} waiting)</h2>
      <div className="space-y-3">
        {exercises.map((exercise) => (
          <Card key={exercise.id} data-testid="review-entry" className={exercise.status === "withdrawn" ? "opacity-70" : ""}>
            <div className="flex items-baseline justify-between gap-2">
              <h3 className="font-semibold">{exercise.name}</h3>
              <span className="text-xs text-muted">Version {exercise.version} · Level {exercise.level}</span>
            </div>
            <p className="text-sm text-muted">{exercise.dose} · {exercise.minutes} min · {exercise.category}</p>
            <details className="mt-2 text-sm">
              <summary className="cursor-pointer font-medium">Read the full entry</summary>
              <ol className="mt-2 list-decimal space-y-1 pl-5">
                {exercise.steps.map((step: string) => <li key={step}>{step}</li>)}
              </ol>
              <p className="mt-2"><span className="font-medium">Easier option:</span> {exercise.easier}</p>
              <p className="mt-1"><span className="font-medium">When to stop:</span> {exercise.stop_when}</p>
              <p className="mt-1"><span className="font-medium">Blocked by:</span> {exercise.movement_tags.join(", ").replaceAll("_", " ") || "nothing"}</p>
              <p className="mt-1"><span className="font-medium">Equipment:</span> {exercise.equipment.join(", ") || "none"}</p>
            </details>
            <p className="mt-2 text-sm"><span className="font-medium">Contraindications:</span> {exercise.contraindications.join("; ")}</p>

            {exercise.status === "approved" && (
              <p className="mt-2 text-sm font-medium text-brand-dark">Approved by {exercise.reviewer_name} on {dateFormat.format(new Date(exercise.reviewed_at))}</p>
            )}
            {exercise.status === "withdrawn" && <p className="mt-2 text-sm font-medium text-danger">Withdrawn. Users won&apos;t get this exercise.</p>}

            <div className="mt-3 grid grid-cols-2 gap-2">
              {exercise.status !== "approved" && (
                <form action={approveExercise}>
                  <input type="hidden" name="id" value={exercise.id} />
                  <SubmitButton className="w-full" pendingLabel="Approving…">{exercise.status === "withdrawn" ? "Approve again" : "Approve"}</SubmitButton>
                </form>
              )}
              {exercise.status === "approved" && (
                <form action={withdrawExercise}>
                  <input type="hidden" name="id" value={exercise.id} />
                  <SubmitButton variant="secondary" className="w-full" pendingLabel="Withdrawing…">Withdraw</SubmitButton>
                </form>
              )}
            </div>
            <EditExerciseForm exercise={exercise as EditableExercise} />
          </Card>
        ))}
      </div>

      <h2 className="mb-2 mt-8 font-semibold">Safety rules</h2>
      <div className="space-y-3">
        <Card><SafetySettingsForm painLimit={settings.defaultPainLimit} /></Card>
        <Card>
          <p className="text-sm font-medium">Built-in urgent symptoms</p>
          <p className="text-xs text-muted">These are set in code and can&apos;t be removed here.</p>
          <ul className="mt-1 list-disc pl-5 text-sm">
            {URGENT_RULES.map((rule) => <li key={rule.code}>{rule.label}</li>)}
          </ul>
          <p className="mt-3 text-sm font-medium">Phrases reviewers added</p>
          {(phrases ?? []).length === 0 && <p className="text-sm text-muted">None yet.</p>}
          <ul className="mt-1 divide-y divide-line text-sm">
            {(phrases ?? []).map((phrase) => (
              <li key={phrase.id} className="flex items-center justify-between py-1">
                <span>&ldquo;{phrase.phrase}&rdquo; <span className="text-xs text-muted">({phrase.added_by})</span></span>
                <form action={removeUrgentPhrase}><input type="hidden" name="id" value={phrase.id} /><button type="submit" className="min-h-11 px-2 text-xs text-danger underline">Remove</button></form>
              </li>
            ))}
          </ul>
          <div className="mt-3"><UrgentPhraseForm /></div>
        </Card>
        <Card>
          <p className="text-sm font-medium">Pacing rules</p>
          <p className="text-xs text-muted">Set in code. Tell the team about any changes.</p>
          <ul className="mt-1 list-disc space-y-1 pl-5 text-sm">
            {PACING_RULE_TEXT.map((rule) => <li key={rule}>{rule}</li>)}
          </ul>
        </Card>
      </div>
    </AppShell>
  );
}
