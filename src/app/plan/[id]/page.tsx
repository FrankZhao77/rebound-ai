import { notFound, redirect } from "next/navigation";
import { AppShell } from "@/components/app-shell";
import { PlanReview } from "@/components/plan-review";
import { PageTitle } from "@/components/ui";
import { isReviewer, requireUser } from "@/lib/data/context";
import { planItemsSchema } from "@/lib/plan/types";

export default async function PlanReviewPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { supabase } = await requireUser();
  const [{ data: plan }, reviewer] = await Promise.all([
    supabase.from("clinician_plans").select("id, items, status").eq("id", id).maybeSingle(),
    isReviewer(supabase),
  ]);
  if (!plan) notFound();
  if (plan.status !== "draft") redirect("/plan");

  return (
    <AppShell reviewer={reviewer}>
      <PageTitle title="Check what we understood" intro="Compare each item with your clinician's words. Correct, remove or add anything." />
      <PlanReview planId={plan.id} initialItems={planItemsSchema.parse(plan.items)} />
    </AppShell>
  );
}
