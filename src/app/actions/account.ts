"use server";

import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { z } from "zod";
import { requireUser } from "@/lib/data/context";
import { logError, logEvent } from "@/lib/log";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";

export type AccountState = { error?: string; message?: string } | null;

async function siteUrl(): Promise<string> {
  const list = await headers();
  const host = list.get("x-forwarded-host") ?? list.get("host") ?? "localhost:3000";
  const protocol = list.get("x-forwarded-proto") ?? (host.startsWith("localhost") ? "http" : "https");
  return `${protocol}://${host}`;
}

// Always answers the same way, so the form doesn't reveal which emails have accounts.
export async function requestReset(_: AccountState, formData: FormData): Promise<AccountState> {
  const email = z.email().safeParse(String(formData.get("email") ?? "").trim());
  if (!email.success) return { error: "Enter a valid email." };
  const supabase = await createClient();
  const { error } = await supabase.auth.resetPasswordForEmail(email.data, { redirectTo: `${await siteUrl()}/auth/callback` });
  if (error) {
    logError("auth.reset_request_failed", error);
    if (error.status === 429) return { error: "Too many reset emails were sent. Please wait a while and try again." };
  }
  return { message: "If there's an account for that email, we've sent a link to reset your password. Check your inbox and spam folder." };
}

export async function setNewPassword(_: AccountState, formData: FormData): Promise<AccountState> {
  const password = String(formData.get("password") ?? "");
  if (password.length < 8) return { error: "Choose a password of at least 8 characters." };
  if (password !== String(formData.get("confirm") ?? "")) return { error: "The two passwords don't match." };
  const { supabase } = await requireUser();
  const { error } = await supabase.auth.updateUser({ password });
  if (error) {
    logError("auth.reset_failed", error);
    return { error: error.code === "same_password" ? "Choose a password you haven't used here before." : "We couldn't change your password. Please request a new link." };
  }
  redirect("/?reset=1");
}

// Permanent deletion (KAN-28): uploaded documents first, then the account, which removes every record.
export async function deleteAccount(_: AccountState, formData: FormData): Promise<AccountState> {
  if (String(formData.get("confirm") ?? "").trim().toUpperCase() !== "DELETE") {
    return { error: "Type DELETE to confirm." };
  }
  const { supabase, userId } = await requireUser();
  const admin = createAdminClient();

  const { data: files, error: listError } = await admin.storage.from("plan-uploads").list(userId, { limit: 1000 });
  if (listError) {
    logError("account.delete_list_failed", listError);
    return { error: "We couldn't delete your account. Please try again." };
  }
  if (files && files.length > 0) {
    const { error: removeError } = await admin.storage.from("plan-uploads").remove(files.map((file) => `${userId}/${file.name}`));
    if (removeError) {
      logError("account.delete_files_failed", removeError);
      return { error: "We couldn't delete your uploaded documents, so nothing was deleted. Please try again." };
    }
  }

  const { error } = await admin.auth.admin.deleteUser(userId);
  if (error) {
    logError("account.delete_failed", error);
    return { error: "We couldn't delete your account. Please try again." };
  }
  await supabase.auth.signOut();
  logEvent("account.deleted");
  redirect("/login?deleted=1");
}

export async function setCalories(formData: FormData): Promise<void> {
  const { supabase, userId } = await requireUser();
  const enabled = formData.get("enabled") === "on";
  const { data: intake } = await supabase.from("intakes").select("eating_disorder").eq("user_id", userId).maybeSingle();
  await supabase.from("profiles").update({ calories_enabled: enabled && !intake?.eating_disorder }).eq("id", userId);
  revalidatePath("/settings");
  revalidatePath("/food");
}

const reminderSchema = z.object({
  enabled: z.boolean(),
  days: z.array(z.number().int().min(0).max(6)).max(7),
  time_of_day: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/),
  timezone: z.string().min(1).max(64),
  push: z.boolean(),
  email: z.boolean(),
});

export async function saveReminders(_: AccountState, formData: FormData): Promise<AccountState> {
  const timezone = String(formData.get("timezone") ?? "");
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: timezone });
  } catch {
    return { error: "We couldn't read your time zone." };
  }
  const parsed = reminderSchema.safeParse({
    enabled: formData.get("enabled") === "on",
    days: formData.getAll("days").map(Number),
    time_of_day: String(formData.get("time_of_day") ?? ""),
    timezone,
    push: formData.get("push") === "on",
    email: formData.get("email") === "on",
  });
  if (!parsed.success) return { error: "Check the days and time." };
  if (parsed.data.enabled && parsed.data.days.length === 0) return { error: "Choose at least one day, or turn reminders off." };
  if (parsed.data.enabled && !parsed.data.push && !parsed.data.email) return { error: "Choose phone notifications, email or both." };

  const { supabase, userId } = await requireUser();
  const { error } = await supabase.from("reminder_prefs").upsert({ user_id: userId, ...parsed.data });
  if (error) {
    logError("reminders.save_failed", error);
    return { error: "We couldn't save your reminders. Please try again." };
  }
  revalidatePath("/settings");
  return { message: parsed.data.enabled ? "Reminders saved." : "Reminders are off." };
}

const subscriptionSchema = z.object({
  endpoint: z.url().startsWith("https://"),
  keys: z.object({ p256dh: z.string().min(1).max(200), auth: z.string().min(1).max(100) }),
});

export async function savePushSubscription(subscription: unknown): Promise<{ ok: boolean }> {
  const parsed = subscriptionSchema.safeParse(subscription);
  if (!parsed.success) return { ok: false };
  const { supabase, userId } = await requireUser();
  const { error } = await supabase.from("push_subscriptions").upsert(
    { user_id: userId, endpoint: parsed.data.endpoint, p256dh: parsed.data.keys.p256dh, auth: parsed.data.keys.auth },
    { onConflict: "endpoint" },
  );
  if (error) logError("push.subscribe_failed", error);
  return { ok: !error };
}
