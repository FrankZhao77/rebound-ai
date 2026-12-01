import Link from "next/link";
import { redirect } from "next/navigation";
import { AppShell } from "@/components/app-shell";
import { CheckinForm } from "@/components/checkin-form";
import { counterText } from "@/lib/coach/daily";
import { Alert, PageTitle } from "@/components/ui";
import { isReviewer, loadCoachContext, requireUser } from "@/lib/data/context";

export default async function TodayPage() {
  const { supabase, userId } = await requireUser();
  const [context, reviewer, { data: active }, { data: profile }, { data: routines }] = await Promise.all([
    loadCoachContext(supabase, userId),
    isReviewer(supabase),
    supabase.from("sessions").select("id").eq("user_id", userId).eq("status", "active").order("created_at", { ascending: false }).limit(1).maybeSingle(),
    supabase.from("profiles").select("notice_accepted_at, tracks").eq("id", userId).maybeSingle(),
    supabase.from("user_routines").select("id, name").eq("user_id", userId).order("created_at"),
  ]);
  if (!profile?.notice_accepted_at || (profile.tracks ?? []).length === 0) redirect("/");
  const rehab = context.tracks.includes("rehab");
  const counter = counterText(context.today.done, context.today.target, context.today.restDay);

  return (
    <AppShell reviewer={reviewer}>
      <PageTitle title="Today's check-in" intro="Tap a few answers. It takes under a minute." />
      <div className="mb-4 space-y-3">
        {context.intake && (
          <div className="rounded-xl border border-brand/20 bg-brand-soft px-4 py-3" data-testid="session-counter" role="status">
            <p className="font-semibold text-brand-dark">{counter.headline}</p>
            <p className="text-sm text-brand-dark">{counter.detail}</p>
            {context.today.belowPrescription && (
              <p className="mt-1 text-xs text-brand-dark">You chose fewer daily sessions than your clinician prescribed. Let them know. <Link href="/settings" className="underline">Change it</Link></p>
            )}
            {context.today.target > 1 && (
              <div className="mt-2 flex gap-1.5" aria-hidden>
                {Array.from({ length: context.today.target }, (_, index) => (
                  <span key={index} className={`h-2 flex-1 rounded-full ${index < context.today.done ? "bg-brand" : "bg-white ring-1 ring-brand/30"}`} />
                ))}
              </div>
            )}
          </div>
        )}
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
      <CheckinForm routines={routines ?? []} />
      <p className="mt-4 text-center text-sm"><Link href="/routines" className="text-brand underline">{(routines ?? []).length > 0 ? "Edit your routines" : "Build your own routine"}</Link></p>
    </AppShell>
  );
}
