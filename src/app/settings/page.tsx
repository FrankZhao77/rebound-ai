import Link from "next/link";
import { logOut } from "@/app/actions/auth";
import { AppShell } from "@/components/app-shell";
import { NoticeText } from "@/components/notice-text";
import { SubmitButton } from "@/components/submit-button";
import { Card, PageTitle } from "@/components/ui";
import { getReviewerNames, isReviewer, requireUser } from "@/lib/data/context";

export default async function SettingsPage() {
  const { supabase } = await requireUser();
  const [reviewers, reviewer] = await Promise.all([getReviewerNames(supabase), isReviewer(supabase)]);
  return (
    <AppShell reviewer={reviewer}>
      <PageTitle title="Settings" />
      <div className="space-y-4">
        <Card>
          <ul className="divide-y divide-line text-sm">
            <li><Link href="/tracks" className="block py-3 font-medium">Change your goals</Link></li>
            <li><Link href="/intake" className="block py-3 font-medium">Edit your details</Link></li>
            <li><Link href="/plan" className="block py-3 font-medium">Clinician instructions</Link></li>
          </ul>
        </Card>
        <Card>
          <h2 className="mb-2 font-semibold">About this app</h2>
          <NoticeText reviewers={reviewers} />
        </Card>
        <form action={logOut}>
          <SubmitButton variant="secondary" className="w-full" pendingLabel="Logging out…">Log out</SubmitButton>
        </form>
      </div>
    </AppShell>
  );
}
