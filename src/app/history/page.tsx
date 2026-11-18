import Link from "next/link";
import { AppShell } from "@/components/app-shell";
import { Card, PageTitle } from "@/components/ui";
import { isReviewer, requireUser } from "@/lib/data/context";

const dateFormat = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });

const STATUS_LABELS: Record<string, string> = { active: "In progress", stopped: "Stopped for pain", complete: "Complete" };

const EVENT_LABELS: Record<string, string> = {
  urgent: "Urgent symptoms flagged",
  pain_limit: "Pain above your limit",
  restriction_violation: "An exercise was removed to respect your restrictions",
  out_of_scope: "A question for your clinician",
  no_compliant_session: "No safe session was possible",
  swap_pain: "An exercise was swapped because it hurt",
};

export default async function HistoryPage() {
  const { supabase } = await requireUser();
  const [{ data: sessions }, { data: logs }, { data: events }, reviewer] = await Promise.all([
    supabase.from("sessions").select("id, focus, status, created_at").order("created_at", { ascending: false }).limit(30),
    supabase.from("exercise_logs").select("session_id, item_name, status, pain_score, logged_at").order("logged_at"),
    supabase.from("safety_events").select("id, kind, created_at").order("created_at", { ascending: false }).limit(20),
    isReviewer(supabase),
  ]);

  return (
    <AppShell reviewer={reviewer}>
      <PageTitle title="History" />
      <Link href="/progress" className="mb-4 inline-block text-sm font-medium text-brand underline">See your progress and get a summary for your clinician</Link>
      <div className="space-y-3">
        {(sessions ?? []).length === 0 && <p className="text-sm text-muted">No sessions yet. <Link href="/today" className="text-brand underline">Check in for today</Link></p>}
        {(sessions ?? []).map((session) => (
          <Card key={session.id}>
            <Link href={`/session/${session.id}`} className="flex items-baseline justify-between gap-2">
              <span className="font-semibold capitalize">{session.focus}</span>
              <span className="text-xs text-muted">{dateFormat.format(new Date(session.created_at))}</span>
            </Link>
            <p className="text-xs text-muted">{STATUS_LABELS[session.status]}</p>
            <ul className="mt-2 space-y-1 text-sm">
              {(logs ?? []).filter((log) => log.session_id === session.id).map((log) => (
                <li key={log.item_name}>
                  {log.item_name}: {log.status}{log.pain_score !== null ? `, pain ${log.pain_score}/10` : ""}
                  <span className="ml-1 text-xs text-muted">{dateFormat.format(new Date(log.logged_at))}</span>
                </li>
              ))}
            </ul>
          </Card>
        ))}
      </div>

      {(events ?? []).length > 0 && (
        <>
          <h2 className="mb-2 mt-6 font-semibold">Safety flags</h2>
          <ul className="space-y-1 text-sm">
            {(events ?? []).map((event) => (
              <li key={event.id}>
                {EVENT_LABELS[event.kind] ?? event.kind}
                <span className="ml-1 text-xs text-muted">{dateFormat.format(new Date(event.created_at))}</span>
              </li>
            ))}
          </ul>
        </>
      )}
    </AppShell>
  );
}
