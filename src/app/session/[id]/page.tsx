import Link from "next/link";
import { notFound } from "next/navigation";
import { AppShell } from "@/components/app-shell";
import { LogForm } from "@/components/log-form";
import { Alert, Card, PageTitle } from "@/components/ui";
import type { SessionItem } from "@/lib/coach/types";
import { getEnforcement, isReviewer, requireUser } from "@/lib/data/context";

function focusTitle(focus: string): string {
  return focus === "full body" ? "Today's session" : `Today's session: ${focus}`;
}

export default async function SessionPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ met?: string }> }) {
  const { id } = await params;
  const { met } = await searchParams;
  const { supabase, userId } = await requireUser();
  const [{ data: session }, { data: logs }, reviewer, enforcement] = await Promise.all([
    supabase.from("sessions").select("*").eq("id", id).maybeSingle(),
    supabase.from("exercise_logs").select("item_key, status, pain_score").eq("session_id", id),
    isReviewer(supabase),
    getEnforcement(supabase, userId),
  ]);
  if (!session) notFound();

  const items = session.items as SessionItem[];
  const logFor = (key: string) => logs?.find((log) => log.item_key === key) ?? null;
  const stopped = session.status === "stopped";
  const hasPrescribed = items.some((item) => item.source === "prescribed");

  return (
    <AppShell reviewer={reviewer}>
      <PageTitle
        title={focusTitle(session.focus)}
        intro={session.minutes > 0 ? `About ${session.minutes} minutes${hasPrescribed ? " of added exercises, plus your prescribed work" : ""}` : undefined}
      />

      <div className="space-y-4">
        {stopped && (
          <Alert tone="danger" title="Stop this session">
            <p>The pain you logged is above your limit of {enforcement.painLimit}/10. Please stop and contact your clinician. This has been saved to your history.</p>
          </Alert>
        )}
        {session.status === "complete" && <Alert tone="info" title="Session complete"><p>Your log is saved. <Link href="/history" className="underline">See your history</Link></p></Alert>}
        {met === "1" && <Alert tone="info"><p>Some prescribed exercises aren&apos;t shown because you&apos;ve done them as often as prescribed this week.</p></Alert>}

        {items.map((item) => {
          const logged = logFor(item.key);
          return (
            <Card key={item.key} data-testid="session-item">
              {item.source === "prescribed" ? (
                <>
                  <p className="mb-1 text-xs font-semibold uppercase tracking-wide text-brand">From your clinician</p>
                  <h2 className="font-semibold">{item.name}</h2>
                  {item.dose && <p className="text-sm">{item.dose}</p>}
                  {item.perWeek !== null && <p className="text-sm">{item.perWeek} times per week</p>}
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
              {stopped && logged && <p className="mt-2 text-sm text-muted">Logged as {logged.status}</p>}
            </Card>
          );
        })}
      </div>
    </AppShell>
  );
}
