import Link from "next/link";
import { redirect } from "next/navigation";
import { AppShell } from "@/components/app-shell";
import { CheckinForm } from "@/components/checkin-form";
import { Alert, PageTitle } from "@/components/ui";
import { getProfile, isReviewer, requireUser } from "@/lib/data/context";

export default async function TodayPage() {
  const { supabase, userId } = await requireUser();
  const [profile, reviewer, { data: active }] = await Promise.all([
    getProfile(supabase, userId),
    isReviewer(supabase),
    supabase.from("sessions").select("id").eq("user_id", userId).eq("status", "active").order("created_at", { ascending: false }).limit(1).maybeSingle(),
  ]);
  if (!profile.noticeAcceptedAt || profile.tracks.length === 0) redirect("/");

  return (
    <AppShell reviewer={reviewer}>
      <PageTitle title="Today's check-in" />
      {active && (
        <div className="mb-4">
          <Alert tone="info"><Link href={`/session/${active.id}`} className="font-semibold underline">Go back to your current session</Link></Alert>
        </div>
      )}
      <CheckinForm />
    </AppShell>
  );
}
