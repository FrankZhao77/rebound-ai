import { acceptNotice } from "@/app/actions/onboarding";
import { PlainShell } from "@/components/app-shell";
import { NoticeText } from "@/components/notice-text";
import { SubmitButton } from "@/components/submit-button";
import { Card, PageTitle } from "@/components/ui";
import { getReviewerNames, requireUser } from "@/lib/data/context";

export default async function WelcomePage() {
  const { supabase } = await requireUser();
  const reviewers = await getReviewerNames(supabase);
  return (
    <PlainShell>
      <PageTitle title="Before you start" />
      <Card><NoticeText reviewers={reviewers} /></Card>
      <form action={acceptNotice} className="mt-4">
        <SubmitButton className="w-full">I understand</SubmitButton>
      </form>
    </PlainShell>
  );
}
