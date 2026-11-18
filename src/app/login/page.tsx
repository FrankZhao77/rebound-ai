import Link from "next/link";
import { logIn } from "@/app/actions/auth";
import { AuthForm } from "@/components/auth-form";
import { PlainShell } from "@/components/app-shell";
import { Alert, PageTitle } from "@/components/ui";

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ deleted?: string }> }) {
  const { deleted } = await searchParams;
  return (
    <PlainShell>
      <PageTitle title="Log in" />
      {deleted && <div className="mb-4"><Alert tone="info"><p>Your account and all of its data have been deleted.</p></Alert></div>}
      <AuthForm action={logIn} submitLabel="Log in" />
      <p className="mt-4 text-sm text-muted">
        <Link href="/forgot" className="font-medium text-brand underline">Forgot your password?</Link>
      </p>
      <p className="mt-2 text-sm text-muted">
        New here? <Link href="/signup" className="font-medium text-brand underline">Create an account</Link>
      </p>
    </PlainShell>
  );
}
