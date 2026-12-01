import Link from "next/link";
import { notFound } from "next/navigation";
import { finishSession } from "@/app/actions/session";
import { AppShell } from "@/components/app-shell";
import { LogForm, SwapForm, type LoggedEntry } from "@/components/log-form";
import { ExercisePrefButtons } from "@/components/exercise-pref-buttons";
import { SubmitButton } from "@/components/submit-button";
import { Alert, Card, PageTitle } from "@/components/ui";
import { todaysRules, NO_QUICK_INPUTS } from "@/lib/coach/checkin";
import { eligibleExercises, swapOptions } from "@/lib/coach/session";
import type { SessionItem } from "@/lib/coach/types";
import { isReviewer, loadCoachContext, requireUser } from "@/lib/data/context";

function focusTitle(focus: string): string {
  return focus === "full body" ? "Today's session" : `Today's session: ${focus}`;
}

export default async function SessionPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ met?: string }> }) {
  const { id } = await params;
  const { met } = await searchParams;
  const { supabase, userId } = await requireUser();
  const [{ data: session }, { data: logs }, reviewer, context] = await Promise.all([
    supabase.from("sessions").select("*").eq("id", id).maybeSingle(),
    supabase.from("exercise_logs").select("item_key, status, pain_score, effort, note").eq("session_id", id),
    isReviewer(supabase),
    loadCoachContext(supabase, userId),
  ]);
  if (!session) notFound();

  const items = session.items as SessionItem[];
  const logFor = (key: string) => (logs?.find((log) => log.item_key === key) ?? null) as LoggedEntry | null;
  const stopped = session.status === "stopped";
  const hasPrescribed = items.some((item) => item.source === "prescribed");

  const eligible = eligibleExercises(context.library, {
    blockedTags: context.enforcement.blockedTags,
    blockAllAdditions: context.enforcement.blockAllAdditions,
    equipment: context.intake?.equipment ?? [],
    rehab: context.tracks.includes("rehab"),
    hidden: context.hidden,
    ...todaysRules(NO_QUICK_INPUTS, session.level ?? context.level),
  });
  const inSession = items.flatMap((item) => (item.source === "library" ? [item.exerciseId] : []));

  return (
    <AppShell reviewer={reviewer}>
      <PageTitle
        title={focusTitle(session.focus)}
        intro={session.minutes > 0 ? `About ${session.minutes} minutes${hasPrescribed ? " of added exercises, plus your prescribed work" : ""}` : undefined}
      />

      <div className="space-y-4">
        {session.reason && (
          <p className="rounded-xl bg-brand-soft px-4 py-3 text-sm text-brand-dark"><span className="font-semibold">Why this session:</span> {session.reason}</p>
        )}
        {stopped && (
          <Alert tone="danger" title="Stop this session">
            <p>The pain you logged is above your limit of {context.enforcement.painLimit}/10. Please stop and contact your clinician. This has been saved to your history.</p>
          </Alert>
        )}
        {session.status === "complete" && <Alert tone="info" title="Session complete"><p>Nice work. Every session counts, however short. <Link href="/profile?tab=progress" className="underline">See your progress</Link></p></Alert>}
        {met === "1" && <Alert tone="info"><p>Some prescribed exercises aren&apos;t shown because you&apos;ve done them as often as prescribed this week.</p></Alert>}
        {session.status === "active" && <p className="text-xs text-muted">Each exercise saves as you log it, so you can leave and come back from Today.</p>}

        {items.map((item) => {
          const logged = logFor(item.key);
          if (logged?.status === "swapped") {
            return (
              <Card key={item.key} data-testid="session-item-swapped" className="opacity-70">
                <p className="text-sm"><span className="font-semibold">{item.name}</span>: swapped{logged.pain_score !== null ? `, pain ${logged.pain_score}/10` : ""}</p>
              </Card>
            );
          }
          return (
            <Card key={item.key} data-testid="session-item">
              {item.source === "prescribed" ? (
                <>
                  <p className="mb-1 text-xs font-semibold uppercase tracking-wide text-brand">From your clinician</p>
                  <h2 className="font-semibold">{item.name}</h2>
                  {item.dose && <p className="text-sm">{item.dose}</p>}
                  {item.perDay ? <p className="text-sm">{item.perDay} time{item.perDay === 1 ? "" : "s"} a day</p> : item.perWeek !== null && <p className="text-sm">{item.perWeek} times per week</p>}
                  {item.sourceQuote && <blockquote className="mt-2 border-l-2 border-line pl-2 text-xs text-muted">&ldquo;{item.sourceQuote}&rdquo;</blockquote>}
                  <p className="mt-2 text-xs text-muted">Do this as your clinician showed you.</p>
                </>
              ) : (
                <>
                  {item.isAddition && <p className="mb-1 text-xs font-semibold uppercase tracking-wide text-caution">Added by the app, not part of your clinician&apos;s plan</p>}
                  <h2 className="font-semibold">{item.name}</h2>
                  <p className="text-sm text-muted">{item.dose}</p>
                  <ol className="mt-2 list-decimal space-y-1 pl-5 text-sm">
                    {item.steps.map((step) => <li key={step}>{step}</li>)}
                  </ol>
                  <p className="mt-2 text-sm"><span className="font-medium">Easier option:</span> {item.easier}</p>
                  <p className="mt-1 text-sm text-danger"><span className="font-medium">When to stop:</span> {item.stopWhen}</p>
                </>
              )}
              {!stopped && <LogForm sessionId={session.id} itemKey={item.key} itemName={item.name} logged={logged} />}
              {!stopped && item.source === "library" && !logged && (
                <SwapForm
                  sessionId={session.id}
                  itemKey={item.key}
                  options={swapOptions(item, context.library, eligible, inSession).map((option) => ({ id: option.id, name: option.name, dose: option.dose }))}
                />
              )}
              {item.source === "library" && (
                <ExercisePrefButtons
                  exerciseId={item.exerciseId}
                  name={item.name}
                  pref={context.favorites.has(item.exerciseId) ? "favorite" : context.hidden.has(item.exerciseId) ? "hidden" : null}
                  sessionId={session.id}
                />
              )}
              {stopped && logged && <p className="mt-2 text-sm text-muted">Logged as {logged.status}</p>}
            </Card>
          );
        })}

        {session.status === "active" && (
          <form action={finishSession} className="space-y-2 pt-2">
            <input type="hidden" name="session_id" value={session.id} />
            <SubmitButton className="w-full" pendingLabel="Finishing…">Finish today&apos;s session</SubmitButton>
            <p className="text-center text-xs text-muted">Anything you haven&apos;t logged stays unlogged. You&apos;ll go to your progress next.</p>
          </form>
        )}
      </div>
    </AppShell>
  );
}
