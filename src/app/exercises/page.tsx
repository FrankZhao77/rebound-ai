import { AppShell } from "@/components/app-shell";
import { ExercisePrefButtons } from "@/components/exercise-pref-buttons";
import { Alert, Card, PageTitle } from "@/components/ui";
import { NO_QUICK_INPUTS, todaysRules } from "@/lib/coach/checkin";
import { ineligibleReason } from "@/lib/coach/session";
import type { LibraryExercise } from "@/lib/coach/types";
import { isReviewer, loadCoachContext, requireUser } from "@/lib/data/context";

// The exercises a user can do, to favorite or hide (KAN-51). Ones their rules rule out are
// listed separately with the reason, and can't be favorited into a session.
export default async function ExercisesPage() {
  const { supabase, userId } = await requireUser();
  const [context, reviewer] = await Promise.all([loadCoachContext(supabase, userId), isReviewer(supabase)]);
  const rules = {
    blockedTags: context.enforcement.blockedTags,
    blockAllAdditions: context.enforcement.blockAllAdditions,
    equipment: context.intake?.equipment ?? [],
    rehab: context.tracks.includes("rehab"),
    ...todaysRules(NO_QUICK_INPUTS, context.level),
  };
  const byName = [...context.library].sort((a, b) => a.name.localeCompare(b.name));
  const hidden = byName.filter((exercise) => context.hidden.has(exercise.id));
  const available = byName.filter((exercise) => !context.hidden.has(exercise.id) && ineligibleReason(exercise, rules) === null);
  const unavailable = byName.filter((exercise) => !context.hidden.has(exercise.id) && ineligibleReason(exercise, rules) !== null);
  const pref = (exercise: LibraryExercise) => (context.favorites.has(exercise.id) ? "favorite" : context.hidden.has(exercise.id) ? "hidden" : null);

  const entry = (exercise: LibraryExercise, note?: string) => (
    <Card key={exercise.id} data-testid="exercise-entry">
      <h3 className="font-semibold">{exercise.name}</h3>
      <p className="text-sm text-muted">{exercise.dose} · {exercise.minutes} min · level {exercise.level}</p>
      {note && <p className="mt-1 text-sm text-caution">Not in your sessions right now: {note}.</p>}
      <ExercisePrefButtons exerciseId={exercise.id} name={exercise.name} pref={pref(exercise)} />
    </Card>
  );

  return (
    <AppShell reviewer={reviewer}>
      <PageTitle title="Your exercises" intro="Favorites come up more often when they fit. Hidden exercises never appear in your sessions." />
      {!context.intake && <Alert tone="info"><p>Complete your details first to see which exercises fit you.</p></Alert>}
      <p className="mb-4 text-sm text-muted">Your clinician&apos;s prescribed exercises always appear as prescribed and can&apos;t be hidden.</p>
      <div className="space-y-6">
        <section aria-labelledby="available" className="space-y-2">
          <h2 id="available" className="font-semibold">Exercises you can do ({available.length})</h2>
          {available.length === 0 ? <p className="text-sm text-muted">None right now.</p> : available.map((exercise) => entry(exercise))}
        </section>
        {hidden.length > 0 && (
          <section aria-labelledby="hidden" className="space-y-2">
            <h2 id="hidden" className="font-semibold">Hidden ({hidden.length})</h2>
            {hidden.map((exercise) => entry(exercise))}
          </section>
        )}
        {unavailable.length > 0 && (
          <details className="text-sm">
            <summary className="cursor-pointer py-1 font-semibold">Not available to you right now ({unavailable.length})</summary>
            <div className="mt-2 space-y-2">{unavailable.map((exercise) => entry(exercise, ineligibleReason(exercise, rules)!))}</div>
          </details>
        )}
      </div>
    </AppShell>
  );
}
