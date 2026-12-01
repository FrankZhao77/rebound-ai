import Link from "next/link";
import { logOut } from "@/app/actions/auth";
import { setCalories } from "@/app/actions/account";
import { DeleteAccountForm, RemindersForm, type ReminderValues } from "@/components/account-forms";
import { AppShell } from "@/components/app-shell";
import { NoticeText } from "@/components/notice-text";
import { SubmitButton } from "@/components/submit-button";
import { Alert, Card, PageTitle } from "@/components/ui";
import { getEnforcement, getProfile, getReviewerNames, isReviewer, requireUser } from "@/lib/data/context";
import { clinicianDailyTarget, dailyChoices, dailyTarget } from "@/lib/coach/daily";
import { ScheduleForm } from "@/components/schedule-form";

export default async function SettingsPage() {
  const { supabase, userId } = await requireUser();
  const [reviewers, reviewer, profile, { data: reminders }, { count: pushDevices }, { data: intake }, enforcement] = await Promise.all([
    getReviewerNames(supabase),
    isReviewer(supabase),
    getProfile(supabase, userId),
    supabase.from("reminder_prefs").select("enabled, days, time_of_day, timezone, push, email").eq("user_id", userId).maybeSingle(),
    supabase.from("push_subscriptions").select("id", { count: "exact", head: true }).eq("user_id", userId),
    supabase.from("intakes").select("eating_disorder, days_per_week, minutes_per_session").eq("user_id", userId).maybeSingle(),
    getEnforcement(supabase, userId),
  ]);
  const weightTrack = profile.tracks.includes("weight");
  const eatingDisorder = intake?.eating_disorder === true;
  const rehab = profile.tracks.includes("rehab");
  // Without saved days, suggest the first days of the week to match the planned number.
  const days = profile.exerciseDays ?? [1, 2, 3, 4, 5, 6, 0].slice(0, intake?.days_per_week ?? 3);

  return (
    <AppShell reviewer={reviewer}>
      <PageTitle title="Settings" />
      <div className="space-y-4">
        <Card>
          <ul className="divide-y divide-line text-sm">
            <li><Link href="/tracks" className="block py-3 font-medium">Change your goals</Link></li>
            <li><Link href="/intake" className="block py-3 font-medium">Edit your details</Link></li>
            <li><Link href="/plan" className="block py-3 font-medium">Clinician instructions</Link></li>
            <li><Link href="/profile?tab=progress" className="block py-3 font-medium">Your progress</Link></li>
            <li><Link href="/exercises" className="block py-3 font-medium">Favorite and hidden exercises</Link></li>
            <li><Link href="/routines" className="block py-3 font-medium">Your routines</Link></li>
            <li><Link href="/profile?tab=about" className="block py-3 font-medium">Personal details</Link></li>
            {weightTrack && profile.caloriesEnabled && !eatingDisorder && <li><Link href="/food" className="block py-3 font-medium">Food log</Link></li>}
          </ul>
        </Card>

        {intake && (
          <Card>
            <h2 className="mb-3 font-semibold">Your schedule</h2>
            <ScheduleForm
              choices={dailyChoices(enforcement, rehab)}
              perDay={dailyTarget(enforcement, rehab, profile.sessionsPerDay)}
              days={days}
              minutes={intake.minutes_per_session}
              clinicianTarget={rehab ? clinicianDailyTarget(enforcement) : null}
            />
          </Card>
        )}

        <Card>
          <h2 className="mb-3 font-semibold">Reminders</h2>
          <RemindersForm values={reminders as ReminderValues | null} vapidKey={process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY ?? null} pushDevices={pushDevices ?? 0} />
        </Card>

        {weightTrack && (
          <Card>
            <h2 className="mb-2 font-semibold">Calorie tracking</h2>
            {eatingDisorder ? (
              <Alert tone="info">
                <p>Calorie tracking is turned off because you shared an eating disorder history. Counting calories can make recovery harder.</p>
                <p>If food or eating feels hard right now, please talk with your clinician. In the US you can also call or text 988 for support any time.</p>
              </Alert>
            ) : (
              <form action={setCalories} className="space-y-3">
                <p className="text-sm text-muted">Optional and off by default. You enter foods yourself, and totals are estimates.</p>
                <label className="flex min-h-11 items-center gap-3 text-sm">
                  <input type="checkbox" name="enabled" defaultChecked={profile.caloriesEnabled} className="size-5 accent-brand" />
                  Turn on calorie tracking
                </label>
                <SubmitButton variant="secondary" className="w-full">Save</SubmitButton>
              </form>
            )}
          </Card>
        )}

        <Card>
          <h2 className="mb-2 font-semibold">About this app</h2>
          <NoticeText reviewers={reviewers} />
        </Card>

        <form action={logOut}>
          <SubmitButton variant="secondary" className="w-full" pendingLabel="Logging out…">Log out</SubmitButton>
        </form>

        <Card>
          <h2 className="mb-2 font-semibold text-danger">Delete your account</h2>
          <DeleteAccountForm />
        </Card>
      </div>
    </AppShell>
  );
}
