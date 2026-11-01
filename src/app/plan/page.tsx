import Link from "next/link";
import { AppShell } from "@/components/app-shell";
import { PlanPasteForm } from "@/components/plan-paste-form";
import { Card, PageTitle } from "@/components/ui";
import { isReviewer, requireUser } from "@/lib/data/context";
import { PLAN_KIND_LABELS, planItemsSchema } from "@/lib/plan/types";

export default async function PlanPage() {
  const { supabase, userId } = await requireUser();
  const [{ data: plan }, reviewer] = await Promise.all([
    supabase.from("clinician_plans").select("items, confirmed_at").eq("user_id", userId).eq("status", "confirmed").maybeSingle(),
    isReviewer(supabase),
  ]);
  const items = plan ? (planItemsSchema.safeParse(plan.items).data ?? []) : [];

  return (
    <AppShell reviewer={reviewer}>
      <PageTitle title="Clinician instructions" intro="Rebound follows these limits. Pasted text is only read as data." />
      {plan && (
        <Card className="mb-6">
          <h2 className="mb-2 font-semibold">Your confirmed plan</h2>
          <ul className="space-y-2 text-sm">
            {items.map((item) => (
              <li key={item.id}>
                <span className="font-medium">{PLAN_KIND_LABELS[item.kind]}:</span> {item.text}
                {item.unclear && <span className="ml-1 text-caution">(unclear, treated cautiously)</span>}
              </li>
            ))}
          </ul>
        </Card>
      )}
      <h2 className="mb-2 font-semibold">{plan ? "Replace it with new instructions" : "Add your instructions"}</h2>
      <PlanPasteForm />
      {!plan && (
        <p className="mt-4 text-sm text-muted">
          Don&apos;t have any? Rehab sessions need a clinician&apos;s plan. You can <Link href="/tracks" className="text-brand underline">change your goals</Link> instead.
        </p>
      )}
    </AppShell>
  );
}
