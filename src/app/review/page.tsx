import { notFound } from "next/navigation";
import { approveExercise } from "@/app/actions/review";
import { AppShell } from "@/components/app-shell";
import { SubmitButton } from "@/components/submit-button";
import { Card, PageTitle } from "@/components/ui";
import { isReviewer, requireUser } from "@/lib/data/context";
import { DEFAULT_PAIN_LIMIT } from "@/lib/safety/pain";
import { URGENT_RULES } from "@/lib/safety/urgent";

const dateFormat = new Intl.DateTimeFormat("en-US", { dateStyle: "medium" });

export default async function ReviewPage() {
  const { supabase } = await requireUser();
  if (!(await isReviewer(supabase))) notFound();
  const { data: exercises } = await supabase.from("exercises").select("*").order("status", { ascending: false }).order("name");

  return (
    <AppShell reviewer>
      <PageTitle title="Review exercises" intro="Only approved entries can reach users. Editing an entry sends it back here." />
      <div className="space-y-3">
        {(exercises ?? []).map((exercise) => (
          <Card key={exercise.id} data-testid="review-entry">
            <div className="flex items-baseline justify-between gap-2">
              <h2 className="font-semibold">{exercise.name}</h2>
              <span className="text-xs text-muted">Version {exercise.version}</span>
            </div>
            <p className="text-sm text-muted">{exercise.dose} · {exercise.minutes} min · {exercise.category}</p>
            <details className="mt-2 text-sm">
              <summary className="cursor-pointer font-medium">Read the full entry</summary>
              <ol className="mt-2 list-decimal space-y-1 pl-5">
                {exercise.steps.map((step: string) => <li key={step}>{step}</li>)}
              </ol>
              <p className="mt-2"><span className="font-medium">Easier option:</span> {exercise.easier}</p>
              <p className="mt-1"><span className="font-medium">When to stop:</span> {exercise.stop_when}</p>
              <p className="mt-1"><span className="font-medium">Blocked by:</span> {exercise.movement_tags.join(", ").replaceAll("_", " ")}</p>
            </details>
            <p className="mt-2 text-sm"><span className="font-medium">Contraindications:</span> {exercise.contraindications.join("; ")}</p>
            {exercise.status === "approved" ? (
              <p className="mt-2 text-sm font-medium text-brand-dark">Approved by {exercise.reviewer_name} on {dateFormat.format(new Date(exercise.reviewed_at))}</p>
            ) : (
              <form action={approveExercise} className="mt-3">
                <input type="hidden" name="id" value={exercise.id} />
                <SubmitButton className="w-full" pendingLabel="Approving…">Approve</SubmitButton>
              </form>
            )}
          </Card>
        ))}
      </div>

      <h2 className="mb-2 mt-6 font-semibold">Safety rules to check</h2>
      <Card>
        <p className="text-sm"><span className="font-medium">Default pain limit:</span> {DEFAULT_PAIN_LIMIT}/10, when a user has no limit from a clinician.</p>
        <p className="mt-2 text-sm font-medium">Urgent symptoms:</p>
        <ul className="mt-1 list-disc pl-5 text-sm">
          {URGENT_RULES.map((rule) => <li key={rule.code}>{rule.label}</li>)}
        </ul>
        <p className="mt-2 text-xs text-muted">These are set in code for now. Tell the team about any changes.</p>
      </Card>
    </AppShell>
  );
}
