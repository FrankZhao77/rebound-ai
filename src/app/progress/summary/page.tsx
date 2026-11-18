import { PrintButton } from "@/components/tracking-forms";
import { getEnforcement, requireUser } from "@/lib/data/context";
import { loadProgress, PROGRESS_WEEKS } from "@/lib/data/progress";
import { PLAN_KIND_LABELS, planItemsSchema } from "@/lib/plan/types";

const dateFormat = new Intl.DateTimeFormat("en-US", { dateStyle: "medium", timeZone: "UTC" });

// A printable summary to share with a clinician (KAN-26). The browser saves it as a PDF.
export default async function SummaryPage() {
  const { supabase, userId } = await requireUser();
  const [progress, enforcement, { data: plan }] = await Promise.all([
    loadProgress(supabase, userId),
    getEnforcement(supabase, userId),
    supabase.from("clinician_plans").select("items").eq("user_id", userId).eq("status", "confirmed").maybeSingle(),
  ]);
  const items = plan ? (planItemsSchema.safeParse(plan.items).data ?? []) : [];
  const first = progress.weeks[0]!.start;

  return (
    <main className="mx-auto max-w-2xl bg-white px-4 py-6 text-ink print:p-0">
      <PrintButton />
      <h1 className="mt-6 text-2xl font-bold">Rebound AI activity summary</h1>
      <p className="text-sm text-muted">
        {dateFormat.format(new Date(`${first}T00:00:00Z`))} to {dateFormat.format(new Date())}. Logged by the patient in a test app, not a medical record.
      </p>

      <h2 className="mt-6 font-semibold">Activity by week</h2>
      <table className="mt-2 w-full border-collapse text-sm">
        <thead>
          <tr className="border-b border-line text-left">
            <th className="py-1.5 pr-2 font-semibold">Week starting</th>
            <th className="py-1.5 pr-2 font-semibold">Days active</th>
            <th className="py-1.5 pr-2 font-semibold">Sessions completed</th>
            <th className="py-1.5 font-semibold">Average logged pain (0 to 10)</th>
          </tr>
        </thead>
        <tbody>
          {[...progress.weeks].reverse().map((week) => (
            <tr key={week.start} className="border-b border-line">
              <td className="py-1.5 pr-2">{dateFormat.format(new Date(`${week.start}T00:00:00Z`))}</td>
              <td className="py-1.5 pr-2">{week.activeDays} of {progress.daysPerWeek} planned</td>
              <td className="py-1.5 pr-2">{week.sessions}</td>
              <td className="py-1.5">{week.averagePain ?? "Not logged"}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="mt-2 text-sm">{progress.painTrend}</p>
      <p className="mt-1 text-sm">Pain or urgent-symptom flags in this period: {progress.flagCount}.</p>

      <h2 className="mt-6 font-semibold">Plan the app is following</h2>
      {items.length > 0 ? (
        <ul className="mt-2 list-disc space-y-1 pl-5 text-sm">
          {items.map((item) => <li key={item.id}>{PLAN_KIND_LABELS[item.kind]}: {item.text}</li>)}
        </ul>
      ) : (
        <p className="mt-2 text-sm">No clinician plan entered.</p>
      )}
      <p className="mt-2 text-sm">Pain limit used: {enforcement.painLimit}/10{enforcement.painLimitFromClinician ? ", from the clinician's plan" : ", the app's default"}.</p>
      {progress.goals && <p className="mt-2 text-sm">Patient&apos;s goal: {progress.goals}</p>}
      <p className="mt-6 text-xs text-muted">Covers the last {PROGRESS_WEEKS} weeks. Rebound AI doesn&apos;t diagnose or interpret symptoms.</p>
    </main>
  );
}
