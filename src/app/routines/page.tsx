import { deleteRoutine, editRoutineOrder } from "@/app/actions/routines";
import { AppShell } from "@/components/app-shell";
import { CreateRoutineForm, RenameRoutineForm } from "@/components/routine-forms";
import { SubmitButton } from "@/components/submit-button";
import { Alert, Card, PageTitle } from "@/components/ui";
import { NO_QUICK_INPUTS, todaysRules } from "@/lib/coach/checkin";
import { eligibleExercises, ineligibleReason } from "@/lib/coach/session";
import { isReviewer, loadCoachContext, requireUser } from "@/lib/data/context";

// The user's own routines (KAN-52). Each one is rechecked against the day's rules when it runs.
export default async function RoutinesPage() {
  const { supabase, userId } = await requireUser();
  const [context, reviewer, { data: routines }] = await Promise.all([
    loadCoachContext(supabase, userId),
    isReviewer(supabase),
    supabase.from("user_routines").select("id, name, exercise_ids").eq("user_id", userId).order("created_at"),
  ]);
  const rules = {
    blockedTags: context.enforcement.blockedTags,
    blockAllAdditions: context.enforcement.blockAllAdditions,
    equipment: context.intake?.equipment ?? [],
    rehab: context.tracks.includes("rehab"),
    ...todaysRules(NO_QUICK_INPUTS, context.level),
  };
  const available = eligibleExercises(context.library, { ...rules, hidden: context.hidden }).sort((a, b) => a.name.localeCompare(b.name));
  const byId = new Map(context.library.map((exercise) => [exercise.id, exercise]));

  const orderButton = (id: string, index: number, action: string, label: string, ariaLabel: string, disabled: boolean) => (
    <form action={editRoutineOrder}>
      <input type="hidden" name="id" value={id} />
      <input type="hidden" name="index" value={index} />
      <input type="hidden" name="action" value={action} />
      <button type="submit" disabled={disabled} aria-label={ariaLabel} className="min-h-11 min-w-11 rounded-lg border border-line bg-white px-2 text-sm disabled:opacity-40">{label}</button>
    </form>
  );

  return (
    <AppShell reviewer={reviewer}>
      <PageTitle title="Your routines" intro="Build a routine you like, then pick it at check-in instead of letting the coach choose." />
      <p className="mb-4 text-sm text-muted">Doses come from the reviewed library and can&apos;t be changed. You can always do the easier option and log it as Modified. Each run is checked against that day&apos;s limits, so some exercises may be left out.</p>
      {!context.intake && <Alert tone="info"><p>Complete your details first to build a routine.</p></Alert>}

      <div className="space-y-4">
        {(routines ?? []).map((routine) => {
          const ids = routine.exercise_ids as string[];
          return (
            <Card key={routine.id} data-testid="routine">
              <h2 className="font-semibold">{routine.name}</h2>
              <ol className="mt-2 space-y-2">
                {ids.map((exerciseId, index) => {
                  const exercise = byId.get(exerciseId);
                  const note = !exercise ? "no longer approved" : context.hidden.has(exerciseId) ? "hidden by you" : ineligibleReason(exercise, rules);
                  return (
                    <li key={`${exerciseId}-${index}`} className="flex items-center justify-between gap-2 text-sm">
                      <span>
                        {index + 1}. {exercise?.name ?? "Unavailable exercise"}
                        {exercise && <span className="text-muted"> ({exercise.dose})</span>}
                        {note && <span className="block text-xs text-caution">Left out for now: {note}</span>}
                      </span>
                      <span className="flex shrink-0 gap-1">
                        {orderButton(routine.id, index, "up", "↑", `Move ${exercise?.name ?? "exercise"} up`, index === 0)}
                        {orderButton(routine.id, index, "down", "↓", `Move ${exercise?.name ?? "exercise"} down`, index === ids.length - 1)}
                        {orderButton(routine.id, index, "remove", "✕", `Remove ${exercise?.name ?? "exercise"}`, ids.length === 1)}
                      </span>
                    </li>
                  );
                })}
              </ol>
              <details className="mt-3 text-sm">
                <summary className="cursor-pointer py-1 font-medium">Rename or delete</summary>
                <div className="mt-2 space-y-2">
                  <RenameRoutineForm id={routine.id} name={routine.name} />
                  <form action={deleteRoutine}>
                    <input type="hidden" name="id" value={routine.id} />
                    <SubmitButton variant="secondary" className="w-full" pendingLabel="Deleting…">Delete routine</SubmitButton>
                  </form>
                </div>
              </details>
            </Card>
          );
        })}

        {context.intake && (
          <Card>
            <h2 className="mb-2 font-semibold">New routine</h2>
            <CreateRoutineForm exercises={available.map((exercise) => ({ id: exercise.id, name: exercise.name, dose: exercise.dose, minutes: exercise.minutes }))} />
          </Card>
        )}
      </div>
    </AppShell>
  );
}
