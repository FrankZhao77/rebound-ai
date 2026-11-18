import { ResetForm } from "@/components/account-forms";
import { PlainShell } from "@/components/app-shell";
import { PageTitle } from "@/components/ui";
import { requireUser } from "@/lib/data/context";

export default async function ResetPage() {
  await requireUser();
  return (
    <PlainShell>
      <PageTitle title="Choose a new password" />
      <ResetForm />
    </PlainShell>
  );
}
