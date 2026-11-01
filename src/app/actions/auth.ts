"use server";

import { redirect } from "next/navigation";
import { z } from "zod";
import { logError } from "@/lib/log";
import { createClient } from "@/lib/supabase/server";

export type AuthState = { error?: string; message?: string } | null;

const credentials = z.object({
  email: z.email(),
  password: z.string().min(8),
});

export async function signUp(_: AuthState, formData: FormData): Promise<AuthState> {
  const parsed = credentials.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { error: "Enter a valid email and a password of at least 8 characters." };

  const supabase = await createClient();
  const { data, error } = await supabase.auth.signUp(parsed.data);
  if (error) {
    logError("auth.signup_failed", error);
    if (error.code === "weak_password") return { error: "Choose a stronger password." };
    if (error.status === 429) return { error: "Too many people are signing up right now. Please try again in a little while." };
    return { error: "We couldn't create that account. Please try again." };
  }
  if (!data.session) return { message: "Check your email to confirm your account, then log in." };
  redirect("/");
}

export async function logIn(_: AuthState, formData: FormData): Promise<AuthState> {
  const parsed = credentials.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { error: "That email or password is incorrect." };

  const supabase = await createClient();
  const { error } = await supabase.auth.signInWithPassword(parsed.data);
  if (error) return { error: "That email or password is incorrect." };
  redirect("/");
}

export async function logOut(): Promise<void> {
  const supabase = await createClient();
  await supabase.auth.signOut();
  redirect("/login");
}
