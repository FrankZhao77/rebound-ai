import Link from "next/link";
import { AppShell } from "@/components/app-shell";
import { PlanPasteForm } from "@/components/plan-paste-form";
import { PlanUploadForm } from "@/components/plan-upload-form";
import { Card, PageTitle } from "@/components/ui";
import { isReviewer, requireUser } from "@/lib/data/context";
import { PLAN_KIND_LABELS, planItemsSchema } from "@/lib/plan/types";

const dateFormat = new Intl.DateTimeFormat("en-US", { dateStyle: "medium" });
const SOURCE_LABELS: Record<string, string> = { text: "pasted text", pdf: "a PDF", photo: "a photo" };

function PlanItems({ raw }: { raw: unknown }) {
  const items = planItemsSchema.safeParse(raw).data ?? [];
  return (
    <ul className="space-y-2 text-sm">
      {items.map((item) => (
        <li key={item.id}>
          <span className="font-medium">{PLAN_KIND_LABELS[item.kind]}:</span> {item.text}
          {item.date && <span className="text-muted"> ({dateFormat.format(new Date(`${item.date}T12:00:00`))})</span>}
          {item.unclear && <span className="ml-1 text-caution">(unclear, treated cautiously)</span>}
        </li>
      ))}
    </ul>
  );
}

export default async function PlanPage() {
  const { supabase, userId } = await requireUser();
  const [{ data: plans }, reviewer] = await Promise.all([
    supabase.from("clinician_plans").select("id, items, status, source_kind, confirmed_at, superseded_at").eq("user_id", userId).in("status", ["confirmed", "superseded"]).order("confirmed_at", { ascending: false }),
    isReviewer(supabase),
  ]);
  const current = plans?.find((plan) => plan.status === "confirmed");
  const history = plans?.filter((plan) => plan.status === "superseded") ?? [];

  return (
    <AppShell reviewer={reviewer}>
      <PageTitle title="Clinician instructions" intro="Rebound follows these limits. Anything you add is only read as data." />
      {current && (
        <Card className="mb-6">
          <h2 className="mb-1 font-semibold">Your current plan</h2>
          <p className="mb-2 text-xs text-muted">From {SOURCE_LABELS[current.source_kind]}, confirmed {dateFormat.format(new Date(current.confirmed_at))}</p>
          <PlanItems raw={current.items} />
        </Card>
      )}

      <h2 className="mb-2 font-semibold">{current ? "Replace it with new instructions" : "Add your instructions"}</h2>
      {current && <p className="mb-3 text-sm text-muted">Your current plan stays in place until you confirm the new one. The old one is kept below.</p>}
      <PlanUploadForm userId={userId} />
      <p className="my-4 text-center text-xs font-medium uppercase tracking-wide text-muted">or paste the text</p>
      <PlanPasteForm />

      {!current && (
        <p className="mt-4 text-sm text-muted">
          Don&apos;t have any? Rehab sessions need a clinician&apos;s plan. You can <Link href="/tracks" className="text-brand underline">change your goals</Link> instead.
        </p>
      )}

      {history.length > 0 && (
        <section className="mt-8">
          <h2 className="mb-2 font-semibold">Earlier plans</h2>
          <div className="space-y-2">
            {history.map((plan) => (
              <details key={plan.id} className="rounded-xl border border-line bg-white p-3">
                <summary className="cursor-pointer text-sm font-medium">
                  {dateFormat.format(new Date(plan.confirmed_at))} to {plan.superseded_at ? dateFormat.format(new Date(plan.superseded_at)) : "replaced"}
                </summary>
                <div className="mt-2"><PlanItems raw={plan.items} /></div>
              </details>
            ))}
          </div>
        </section>
      )}
    </AppShell>
  );
}
