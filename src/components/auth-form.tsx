"use client";

import { useActionState } from "react";
import type { AuthState } from "@/app/actions/auth";
import { SubmitButton } from "./submit-button";
import { Alert, Field, inputClass } from "./ui";

export function AuthForm({
  action,
  submitLabel,
  newPassword,
}: {
  action: (state: AuthState, formData: FormData) => Promise<AuthState>;
  submitLabel: string;
  newPassword?: boolean;
}) {
  const [state, formAction] = useActionState(action, null);
  return (
    <form action={formAction} className="space-y-4">
      {state?.error && <Alert tone="danger">{state.error}</Alert>}
      {state?.message && <Alert tone="info">{state.message}</Alert>}
      <Field label="Email">
        <input name="email" type="email" required autoComplete="email" className={inputClass} />
      </Field>
      <Field label="Password" hint={newPassword ? "At least 8 characters" : undefined}>
        <input
          name="password"
          type="password"
          required
          minLength={8}
          autoComplete={newPassword ? "new-password" : "current-password"}
          className={inputClass}
        />
      </Field>
      <SubmitButton className="w-full" pendingLabel="One moment…">{submitLabel}</SubmitButton>
    </form>
  );
}
