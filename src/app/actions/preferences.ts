"use server";

import { revalidatePath } from "next/cache";
import { belowPrescription, clinicianDailyTarget, dailyChoices } from "@/lib/coach/daily";
import { getEnforcement, getProfile, requireUser } from "@/lib/data/context";
import { logError } from "@/lib/log";

export type PreferenceState = { error?: string; message?: string } | null;

// Sessions per day, exercise days and default length (KAN-50). The allowed choices come from
// code, so a rehab user can't pick more daily sessions than the clinician prescribed.
export async function saveSchedule(_: PreferenceState, formData: FormData): Promise<PreferenceState> {
  const perDay = Number(formData.get("sessions_per_day"));
  const days = [...new Set(formData.getAll("days").map(Number))].filter((day) => Number.isInteger(day) && day >= 0 && day <= 6).sort();
  const minutes = Number(formData.get("minutes_per_session"));

  const { supabase, userId } = await requireUser();
  const [profile, enforcement, { data: intake }] = await Promise.all([
    getProfile(supabase, userId),
    getEnforcement(supabase, userId),
    supabase.from("intakes").select("user_id").eq("user_id", userId).maybeSingle(),
  ]);
  if (!intake) return { error: "Complete your details first." };
  const rehab = profile.tracks.includes("rehab");

  if (!dailyChoices(enforcement, rehab).includes(perDay)) {
    return { error: rehab ? `Choose up to ${clinicianDailyTarget(enforcement)} a day, which is what your clinician prescribed.` : "Choose 1, 2 or 3 sessions a day." };
  }
  if (days.length === 0) return { error: "Choose at least one exercise day." };
  if (!Number.isInteger(minutes) || minutes < 5 || minutes > 120) return { error: "Session length must be from 5 to 120 minutes." };

  const [profileUpdate, intakeUpdate] = await Promise.all([
    supabase.from("profiles").update({ sessions_per_day: perDay, exercise_days: days }).eq("id", userId),
    supabase.from("intakes").update({ days_per_week: days.length, minutes_per_session: minutes, updated_at: new Date().toISOString() }).eq("user_id", userId),
  ]);
  if (profileUpdate.error || intakeUpdate.error) {
    logError("schedule.save_failed", profileUpdate.error ?? intakeUpdate.error);
    return { error: "We couldn't save your schedule. Please try again." };
  }
  revalidatePath("/settings");
  revalidatePath("/today");
  revalidatePath("/profile");
  return {
    message: belowPrescription(enforcement, rehab, perDay)
      ? `Saved. Your clinician prescribed ${clinicianDailyTarget(enforcement)} a day, so let them know you're aiming for ${perDay}.`
      : "Saved.",
  };
}

// Favorite, hide or reset one exercise (KAN-51). Only approved library entries can be marked.
export async function setExercisePref(formData: FormData): Promise<void> {
  const exerciseId = String(formData.get("exercise_id") ?? "");
  const pref = String(formData.get("pref") ?? "");
  const { supabase, userId } = await requireUser();
  const { data: exercise } = await supabase.from("exercises").select("id").eq("id", exerciseId).eq("status", "approved").maybeSingle();
  if (!exercise) return;

  const { error } = pref === "favorite" || pref === "hidden"
    ? await supabase.from("exercise_prefs").upsert({ user_id: userId, exercise_id: exerciseId, pref })
    : await supabase.from("exercise_prefs").delete().eq("user_id", userId).eq("exercise_id", exerciseId);
  if (error) logError("exercise_pref.save_failed", error);

  revalidatePath("/exercises");
  const sessionId = String(formData.get("session_id") ?? "");
  if (sessionId) revalidatePath(`/session/${sessionId}`);
}
