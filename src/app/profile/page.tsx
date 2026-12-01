import Link from "next/link";
import { confirmClearance, deleteCondition, deleteMedication, setConditionStatus, setMedicationsInSummary } from "@/app/actions/profile";
import { AppShell } from "@/components/app-shell";
import { ProgressView } from "@/components/progress-view";
import { DetailsForm, type DetailsValues } from "@/components/details-form";
import { AddConditionForm, EditConditionForm, MedicationForm, type MedicationValues } from "@/components/profile-forms";
import { SubmitButton } from "@/components/submit-button";
import { Alert, Card, CheckOption, PageTitle } from "@/components/ui";
import type { SessionItem } from "@/lib/coach/types";
import { listConditions, otherConditionTexts } from "@/lib/data/conditions";
import { getEnforcement, getProfile, getToday, isReviewer, requireUser, type Db } from "@/lib/data/context";
import { conditionEffect, needsClearance } from "@/lib/safety/concerning";

const TABS = [
  { id: "progress", label: "Progress" },
  { id: "history", label: "History" },
  { id: "conditions", label: "Conditions" },
  { id: "prescriptions", label: "Prescriptions" },
  { id: "about", label: "About me" },
] as const;
type Tab = (typeof TABS)[number]["id"];

const PAGE_SIZE = 20;
const dateOnly = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" });
const formatDate = (iso: string) => dateOnly.format(new Date(`${iso}T00:00:00Z`));

const OUTCOMES: Record<string, string> = {
  session: "Session built",
  urgent: "Urgent care advice, no workout",
  pain_flag: "Pain above your limit, no workout",
  out_of_scope: "A question for your clinician, no workout",
  needs_intake: "No session: details were missing",
  needs_clearance: "No session: clinician clearance needed",
  needs_plan: "No session: clinician instructions needed",
  library_empty: "No session: no approved exercises yet",
  no_compliant_session: "No safe session fit your limits",
  plan_met: "Nothing due: weekly plan already met",
  ai_failed: "No session: the coach was unavailable",
};
const FLAGGED = ["urgent", "pain_flag"];
const SESSION_STATUS: Record<string, string> = { active: "in progress", stopped: "stopped for pain", complete: "complete" };

export default async function ProfilePage({ searchParams }: { searchParams: Promise<{ tab?: string; page?: string }> }) {
  const params = await searchParams;
  const tab: Tab = TABS.some((candidate) => candidate.id === params.tab) ? (params.tab as Tab) : "progress";
  const page = Math.max(0, Number.parseInt(params.page ?? "0", 10) || 0);
  const { supabase, userId } = await requireUser();
  const reviewer = await isReviewer(supabase);

  return (
    <AppShell reviewer={reviewer}>
      <PageTitle title="Profile" />
      <nav aria-label="Profile sections" className="mb-5 grid grid-cols-3 gap-1 rounded-xl sm:grid-cols-5 bg-white p-1 ring-1 ring-line">
        {TABS.map((item) => (
          <Link
            key={item.id}
            href={`/profile?tab=${item.id}`}
            aria-current={item.id === tab ? "page" : undefined}
            className={`flex min-h-11 items-center justify-center rounded-lg text-sm font-semibold ${item.id === tab ? "bg-brand text-white" : "text-ink hover:bg-page"}`}
          >
            {item.label}
          </Link>
        ))}
      </nav>
      <h2 className="sr-only">{TABS.find((item) => item.id === tab)!.label}</h2>
      {tab === "progress" && <ProgressView supabase={supabase} userId={userId} />}
      {tab === "history" && <HistoryTab supabase={supabase} page={page} />}
      {tab === "conditions" && <ConditionsTab supabase={supabase} userId={userId} />}
      {tab === "prescriptions" && <PrescriptionsTab supabase={supabase} userId={userId} />}
      {tab === "about" && <AboutTab supabase={supabase} userId={userId} />}
    </AppShell>
  );
}

// Past check-ins, newest first (KAN-45). What the user wrote stays folded away until opened.
async function HistoryTab({ supabase, page }: { supabase: Db; page: number }) {
  const from = page * PAGE_SIZE;
  // Times show in the time zone the user set for reminders, or Central time by default.
  const { data: prefs } = await supabase.from("reminder_prefs").select("timezone").maybeSingle();
  const dateTime = new Intl.DateTimeFormat("en-US", { weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit", timeZone: prefs?.timezone ?? "America/Chicago" });
  const { data: checkins } = await supabase
    .from("checkins")
    .select("id, body, minutes, energy, soreness, pain_score, keep_easy, outcome, created_at")
    .order("created_at", { ascending: false })
    .range(from, from + PAGE_SIZE);
  const rows = (checkins ?? []).slice(0, PAGE_SIZE);
  const hasMore = (checkins ?? []).length > PAGE_SIZE;
  const ids = rows.map((row) => row.id);
  const { data: sessions } = ids.length
    ? await supabase.from("sessions").select("id, checkin_id, focus, status, items").in("checkin_id", ids)
    : { data: [] };
  const sessionIds = (sessions ?? []).map((session) => session.id);
  const { data: logs } = sessionIds.length
    ? await supabase.from("exercise_logs").select("session_id, item_key, item_name, status, pain_score").in("session_id", sessionIds)
    : { data: [] };

  if (rows.length === 0) {
    return <p className="text-sm text-muted">{page === 0 ? "No check-ins yet. " : "No more check-ins. "}<Link href="/today" className="text-brand underline">Check in for today</Link></p>;
  }

  return (
    <div className="space-y-3">
      {rows.map((checkin) => {
        const session = sessions?.find((candidate) => candidate.checkin_id === checkin.id);
        const sessionLogs = session ? (logs ?? []).filter((log) => log.session_id === session.id) : [];
        const answers = [
          checkin.minutes !== null ? `${checkin.minutes} min` : null,
          checkin.energy ? `energy ${checkin.energy}` : null,
          checkin.soreness ? `soreness ${checkin.soreness}` : null,
          checkin.pain_score !== null ? `pain ${checkin.pain_score}/10` : null,
          checkin.keep_easy ? "easy day" : null,
        ].filter(Boolean);
        return (
          <Card key={checkin.id} data-testid="checkin-entry">
            <div className="flex items-baseline justify-between gap-2">
              <p className="font-semibold">{dateTime.format(new Date(checkin.created_at))}</p>
            </div>
            {answers.length > 0 && <p className="text-sm text-muted">{answers.join(" · ")}</p>}
            <p className={`mt-1 text-sm font-medium ${FLAGGED.includes(checkin.outcome) ? "text-danger" : ""}`}>{OUTCOMES[checkin.outcome] ?? "Checked in"}</p>
            {checkin.body && (
              <details className="mt-2 text-sm">
                <summary className="cursor-pointer py-1 text-brand">Show what you wrote</summary>
                <p className="mt-1 whitespace-pre-wrap rounded-lg bg-page p-2">{checkin.body}</p>
              </details>
            )}
            {session && (
              <div className="mt-2 border-t border-line pt-2 text-sm">
                <Link href={`/session/${session.id}`} className="font-medium text-brand underline">
                  Session: {session.focus}, {SESSION_STATUS[session.status] ?? session.status}
                </Link>
                <ul className="mt-1 space-y-0.5">
                  {(session.items as SessionItem[]).map((item) => {
                    const log = sessionLogs.find((entry) => entry.item_key === item.key);
                    return (
                      <li key={item.key} className="text-muted">
                        {item.name}: {log ? `${log.status}${log.pain_score !== null ? `, pain ${log.pain_score}/10` : ""}` : "not logged"}
                      </li>
                    );
                  })}
                </ul>
              </div>
            )}
          </Card>
        );
      })}
      <div className="flex justify-between text-sm">
        {page > 0 ? <Link href={`/profile?tab=history&page=${page - 1}`} className="min-h-11 py-3 font-medium text-brand underline">Newer check-ins</Link> : <span />}
        {hasMore && <Link href={`/profile?tab=history&page=${page + 1}`} className="min-h-11 py-3 font-medium text-brand underline">Older check-ins</Link>}
      </div>
    </div>
  );
}

// Conditions, kept in step with the intake form (KAN-46).
async function ConditionsTab({ supabase, userId }: { supabase: Db; userId: string }) {
  const [conditions, profile, { data: intake }, others] = await Promise.all([
    listConditions(supabase, userId),
    getProfile(supabase, userId),
    supabase.from("intakes").select("concerning, health_history, clearance_confirmed_at").eq("user_id", userId).maybeSingle(),
    otherConditionTexts(supabase, userId),
  ]);
  if (!intake) {
    return <Alert tone="info"><p>Complete <Link href="/intake" className="underline">your details</Link> first, and your conditions will show here.</p></Alert>;
  }
  const clearanceNeeded = needsClearance(intake.concerning, intake.health_history, others) && intake.clearance_confirmed_at === null;
  const current = conditions.filter((condition) => condition.status === "current");
  const past = conditions.filter((condition) => condition.status === "past");

  const renderCondition = (condition: (typeof conditions)[number]) => {
    const effect = condition.status === "current" || condition.kind === "eating_disorder" ? conditionEffect(condition.kind, condition.name, condition.note) : null;
    return (
      <Card key={condition.id} data-testid="condition">
        <h3 className="font-semibold">{condition.name}</h3>
        {condition.since && <p className="text-sm text-muted">Since {formatDate(condition.since)}</p>}
        {condition.note && <p className="mt-1 text-sm">{condition.note}</p>}
        {effect && <p className="mt-1 text-sm font-medium text-caution">{effect}</p>}
        <div className="mt-3 grid grid-cols-2 gap-2">
          <form action={setConditionStatus}>
            <input type="hidden" name="id" value={condition.id} />
            <input type="hidden" name="status" value={condition.status === "current" ? "past" : "current"} />
            <SubmitButton variant="secondary" className="w-full">{condition.status === "current" ? "Mark as past" : "Mark as current"}</SubmitButton>
          </form>
          <form action={deleteCondition}>
            <input type="hidden" name="id" value={condition.id} />
            <SubmitButton variant="secondary" className="w-full" pendingLabel="Removing…">Remove</SubmitButton>
          </form>
        </div>
        <details className="mt-2 text-sm">
          <summary className="cursor-pointer py-1 font-medium">Edit</summary>
          <EditConditionForm condition={condition} />
        </details>
      </Card>
    );
  };

  return (
    <div className="space-y-4">
      <p className="text-sm text-muted">Changes here also update your details form. Marking a condition as past never changes your clinician&apos;s plan or its restrictions.</p>
      {clearanceNeeded && (
        <Alert tone="caution" title="Get clinician clearance first">
          <p>One of your current conditions means sessions need a clinician&apos;s clearance. No session will be generated until you confirm it.</p>
          <form action={confirmClearance} className="space-y-2">
            <CheckOption name="clearance" label="A clinician has cleared me to exercise" />
            <SubmitButton variant="secondary" className="w-full">Confirm</SubmitButton>
          </form>
        </Alert>
      )}
      <section aria-labelledby="current-conditions" className="space-y-2">
        <h3 id="current-conditions" className="font-semibold">Current</h3>
        {current.length === 0 ? <p className="text-sm text-muted">None listed.</p> : current.map(renderCondition)}
      </section>
      {past.length > 0 && (
        <section aria-labelledby="past-conditions" className="space-y-2">
          <h3 id="past-conditions" className="font-semibold">Past</h3>
          {past.map(renderCondition)}
        </section>
      )}
      {intake.health_history && (
        <Card>
          <h3 className="font-semibold">Other health notes from your details</h3>
          <p className="mt-1 whitespace-pre-wrap text-sm">{intake.health_history}</p>
          <Link href="/intake" className="mt-2 inline-block text-sm text-brand underline">Edit your details</Link>
        </Card>
      )}
      <Card>
        <h3 className="mb-2 font-semibold">Add a condition</h3>
        <AddConditionForm weightTrack={profile.tracks.includes("weight")} />
      </Card>
    </div>
  );
}

// Prescribed exercises from the confirmed plan (KAN-48) and the user's own medication list (KAN-47).
async function PrescriptionsTab({ supabase, userId }: { supabase: Db; userId: string }) {
  const week = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000).toISOString();
  const [enforcement, { data: logs }, { data: medications }, { data: profile }, today] = await Promise.all([
    getEnforcement(supabase, userId),
    supabase.from("exercise_logs").select("item_key").eq("user_id", userId).eq("status", "done").like("item_key", "rx:%").gte("logged_at", week),
    supabase.from("medications").select("id, name, dose, frequency, started_on, note").eq("user_id", userId).order("created_at"),
    supabase.from("profiles").select("include_medications_in_summary").eq("id", userId).maybeSingle(),
    getToday(supabase, userId),
  ]);
  const done = (key: string) => (logs ?? []).filter((log) => log.item_key === key).length;

  return (
    <div className="space-y-6">
      <section aria-labelledby="prescribed" className="space-y-2">
        <h3 id="prescribed" className="font-semibold">Exercises your clinician prescribed</h3>
        {!enforcement.hasConfirmedPlan ? (
          <p className="text-sm text-muted">You don&apos;t have a confirmed clinician plan. <Link href="/plan" className="text-brand underline">Add your clinician&apos;s instructions</Link></p>
        ) : enforcement.prescribed.length === 0 ? (
          <p className="text-sm text-muted">Your confirmed plan doesn&apos;t list any exercises.</p>
        ) : (
          enforcement.prescribed.map((rx) => (
            <Card key={rx.key} data-testid="prescribed">
              <h4 className="font-semibold">{rx.name}</h4>
              {rx.dose && <p className="text-sm">{rx.dose}</p>}
              {rx.perDay !== null && (
                <p className="text-sm font-medium">Today: {today.prescribedDone[rx.key] ?? 0} of {rx.perDay} time{rx.perDay === 1 ? "" : "s"}</p>
              )}
              <p className="text-sm">
                {rx.perWeek !== null ? `${done(rx.key)} of ${rx.perWeek} times in the past 7 days` : `Done ${done(rx.key)} times in the past 7 days`}
              </p>
              {rx.sourceQuote && <blockquote className="mt-2 border-l-2 border-line pl-2 text-xs text-muted">&ldquo;{rx.sourceQuote}&rdquo;</blockquote>}
            </Card>
          ))
        )}
        {enforcement.hasConfirmedPlan && (
          <p className="text-sm"><Link href="/plan" className="text-brand underline">Update your plan or see earlier plans</Link></p>
        )}
      </section>

      <section aria-labelledby="medications" className="space-y-2">
        <h3 id="medications" className="font-semibold">Medications you take</h3>
        <p className="text-sm text-muted">A record for you and your clinician. The app never uses this list and never advises on medication. Ask your clinician or pharmacist about any changes.</p>
        {(medications ?? []).length === 0 && <p className="text-sm text-muted">None listed.</p>}
        {((medications ?? []) as MedicationValues[]).map((medication) => (
          <Card key={medication.id} data-testid="medication">
            <h4 className="font-semibold">{medication.name}</h4>
            {(medication.dose || medication.frequency) && <p className="text-sm">{[medication.dose, medication.frequency].filter(Boolean).join(", ")}</p>}
            {medication.started_on && <p className="text-sm text-muted">Started {formatDate(medication.started_on)}</p>}
            {medication.note && <p className="mt-1 text-sm">{medication.note}</p>}
            <details className="mt-2 text-sm">
              <summary className="cursor-pointer py-1 font-medium">Edit</summary>
              <div className="mt-2"><MedicationForm medication={medication} /></div>
            </details>
            <form action={deleteMedication} className="mt-2">
              <input type="hidden" name="id" value={medication.id} />
              <SubmitButton variant="secondary" className="w-full" pendingLabel="Removing…">Remove</SubmitButton>
            </form>
          </Card>
        ))}
        <Card>
          <h4 className="mb-2 font-semibold">Add a medication</h4>
          <MedicationForm />
        </Card>
        <form action={setMedicationsInSummary} className="space-y-2">
          <CheckOption name="include" label="Include my medications in the summary for my clinician" defaultChecked={profile?.include_medications_in_summary} />
          <SubmitButton variant="secondary" className="w-full">Save</SubmitButton>
        </form>
      </section>
    </div>
  );
}

// Personal and contact details for clinicians (KAN-53). A record only, used nowhere else.
async function AboutTab({ supabase, userId }: { supabase: Db; userId: string }) {
  const { data } = await supabase.from("personal_details").select("*").eq("user_id", userId).maybeSingle();
  return (
    <div className="space-y-4">
      <p className="text-sm text-muted">
        Details your doctor or clinician may need. Every field is optional. The app never uses them and they only appear in your clinician summary if you choose.
      </p>
      <Card>
        <DetailsForm values={(data ?? {}) as DetailsValues} />
      </Card>
    </div>
  );
}
