import Link from "next/link";
import { ForgotForm } from "@/components/account-forms";
import { PlainShell } from "@/components/app-shell";
import { Alert, PageTitle } from "@/components/ui";

export default async function ForgotPage({ searchParams }: { searchParams: Promise<{ expired?: string }> }) {
  const { expired } = await searchParams;
  return (
    <PlainShell>
      <PageTitle title="Reset your password" intro="We'll email you a link to choose a new one." />
      {expired && <div className="mb-4"><Alert tone="caution"><p>That reset link has expired or was already used. Request a new one below.</p></Alert></div>}
      <ForgotForm />
      <p className="mt-4 text-sm text-muted"><Link href="/login" className="font-medium text-brand underline">Back to log in</Link></p>
    </PlainShell>
  );
}
