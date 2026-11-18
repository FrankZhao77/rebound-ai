import Link from "next/link";
import { redirect } from "next/navigation";
import { AppShell } from "@/components/app-shell";
import { CheckinForm } from "@/components/checkin-form";
import { Alert, PageTitle } from "@/components/ui";
import { isReviewer, loadCoachContext, requireUser } from "@/lib/data/context";

export default async function TodayPage() {
  const { supabase, userId } = await requireUser();
  const [context, reviewer, { data: active }, { data: profile }] = await Promise.all([
    loadCoachContext(supabase, userId),
    isReviewer(supabase),
    supabase.from("sessions").select("id").eq("user_id", userId).eq("status", "active").order("created_at", { ascending: false }).limit(1).maybeSingle(),
    supabase.from("profiles").select("notice_accepted_at, tracks").eq("id", userId).maybeSingle(),
  ]);
  if (!profile?.notice_accepted_at || (profile.tracks ?? []).length === 0) redirect("/");
  const rehab = context.tracks.includes("rehab");

  return (
    <AppShell reviewer={reviewer}>
      <PageTitle title="Today's check-in" intro="Tap a few answers. It takes under a minute." />
      <div className="mb-4 space-y-3">
        {active && (
          <Alert tone="info"><Link href={`/session/${active.id}`} className="font-semibold underline">Go back to your current session</Link></Alert>
        )}
        {context.planExpired && (
          <Alert tone="caution" title="Your plan's end date has passed">
            <p>Please check with your clinician about what comes next. Until then, the app keeps following your current plan and won&apos;t progress you on its own.</p>
            <Link href="/plan" className="font-semibold underline">Update your plan</Link>
          </Alert>
        )}
        {!rehab && context.intake && (
          <p className="rounded-xl border border-line bg-white px-4 py-3 text-sm" data-testid="level">
            <span className="font-semibold">Level {context.level} of 3.</span> {context.pacing.reason}
          </p>
        )}
      </div>
      <CheckinForm />
    </AppShell>
  );
}
