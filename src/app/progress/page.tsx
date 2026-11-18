import Link from "next/link";
import { deleteWeight } from "@/app/actions/tracking";
import { AppShell } from "@/components/app-shell";
import { ConsistencyChart, PainChart } from "@/components/progress-charts";
import { WeightForm } from "@/components/tracking-forms";
import { buttonClass, Card, PageTitle } from "@/components/ui";
import { getProfile, isReviewer, requireUser } from "@/lib/data/context";
import { loadProgress, PROGRESS_WEEKS } from "@/lib/data/progress";

const dateFormat = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", timeZone: "UTC" });

export default async function ProgressPage() {
  const { supabase, userId } = await requireUser();
  const [progress, profile, reviewer] = await Promise.all([loadProgress(supabase, userId), getProfile(supabase, userId), isReviewer(supabase)]);
  const thisWeek = progress.weeks.at(-1)!;
  const latestWeight = progress.weights[0];

  return (
    <AppShell reviewer={reviewer}>
      <PageTitle title="Your progress" intro={`The last ${PROGRESS_WEEKS} weeks. Every session counts, however short.`} />
      <div className="space-y-4">
        <Card>
          <h2 className="font-semibold">This week</h2>
          <p className="mt-1 text-sm">
            {thisWeek.activeDays} of your {progress.daysPerWeek} planned days so far, and {progress.completedSessions} completed session{progress.completedSessions === 1 ? "" : "s"} in {PROGRESS_WEEKS} weeks.
          </p>
          {progress.goals && <p className="mt-2 text-sm text-muted">Your goal: {progress.goals}</p>}
        </Card>

        <Card>
          <h2 className="mb-2 font-semibold">Consistency</h2>
          <ConsistencyChart weeks={progress.weeks} target={progress.daysPerWeek} />
        </Card>

        <Card>
          <h2 className="mb-1 font-semibold">Pain you logged</h2>
          <p className="mb-2 text-sm">{progress.painTrend}</p>
          <PainChart weeks={progress.weeks} />
          <p className="mt-2 text-xs text-muted">This shows what you logged. It isn&apos;t a diagnosis, so talk with your clinician about any changes.</p>
        </Card>

        {profile.tracks.includes("weight") && (
          <Card>
            <h2 className="mb-1 font-semibold">Weight (optional)</h2>
            <p className="mb-3 text-sm text-muted">Log it only if it helps you. Day-to-day changes are normal.</p>
            {latestWeight && (
              <p className="mb-3 text-sm">
                Latest: {latestWeight.weight_lbs} lbs on {dateFormat.format(new Date(`${latestWeight.logged_on}T00:00:00Z`))}
                {progress.goalWeight ? `. Your goal is ${progress.goalWeight} lbs.` : "."}
              </p>
            )}
            <WeightForm />
            {progress.weights.length > 0 && (
              <ul className="mt-3 divide-y divide-line text-sm">
                {progress.weights.map((entry) => (
                  <li key={entry.id} className="flex items-center justify-between py-1.5">
                    <span>{dateFormat.format(new Date(`${entry.logged_on}T00:00:00Z`))}: {entry.weight_lbs} lbs</span>
                    <form action={deleteWeight}><input type="hidden" name="id" value={entry.id} /><button type="submit" className="min-h-11 px-2 text-xs text-muted underline">Remove</button></form>
                  </li>
                ))}
              </ul>
            )}
          </Card>
        )}

        <Link href="/progress/summary" className={`${buttonClass.primary} w-full`}>Get a summary for your clinician</Link>
      </div>
    </AppShell>
  );
}
