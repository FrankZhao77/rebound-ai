import Link from "next/link";
import { logIn } from "@/app/actions/auth";
import { AuthForm } from "@/components/auth-form";
import { PlainShell } from "@/components/app-shell";
import { PageTitle } from "@/components/ui";

export default function LoginPage() {
  return (
    <PlainShell>
      <PageTitle title="Log in" />
      <AuthForm action={logIn} submitLabel="Log in" />
      <p className="mt-4 text-sm text-muted">
        New here? <Link href="/signup" className="font-medium text-brand underline">Create an account</Link>
      </p>
    </PlainShell>
  );
}
