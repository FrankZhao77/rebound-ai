import Link from "next/link";
import { signUp } from "@/app/actions/auth";
import { AuthForm } from "@/components/auth-form";
import { PlainShell } from "@/components/app-shell";
import { PageTitle } from "@/components/ui";

export default function SignupPage() {
  return (
    <PlainShell>
      <PageTitle title="Create your account" intro="Anyone can join this test version." />
      <AuthForm action={signUp} submitLabel="Sign up" newPassword />
      <p className="mt-4 text-sm text-muted">
        Already have an account? <Link href="/login" className="font-medium text-brand underline">Log in</Link>
      </p>
    </PlainShell>
  );
}
