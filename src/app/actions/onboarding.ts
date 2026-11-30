"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { requireUser } from "@/lib/data/context";
import { logError } from "@/lib/log";
import { isConcerningCondition, needsClearance } from "@/lib/safety/concerning";
import { checkGoalText, checkWeightGoal } from "@/lib/safety/weight";
import { otherConditionTexts, syncIntakeConditions } from "@/lib/data/conditions";

// Intake errors send the answers back, because React clears a form after its action runs.
export type FormState = { error?: string; saved?: string; values?: ReturnType<typeof readAnswers> } | null;

export async function acceptNotice(): Promise<void> {
  const { supabase, userId } = await requireUser();
  await supabase.from("profiles").update({ notice_accepted_at: new Date().toISOString() }).eq("id", userId);
  redirect("/");
}

const TRACKS = ["rehab", "prehab", "weight"];

export async function saveTracks(_: FormState, formData: FormData): Promise<FormState> {
  const tracks = formData.getAll("tracks").map(String).filter((track) => TRACKS.includes(track));
  if (tracks.length === 0) return { error: "Choose at least one goal." };

  const { supabase, userId } = await requireUser();
  const { error } = await supabase.from("profiles").update({ tracks }).eq("id", userId);
  if (error) {
    logError("tracks.save_failed", error);
    return { error: "We couldn't save your goals. Please try again." };
  }
  revalidatePath("/", "layout");
  redirect("/");
}

const optionalNumber = (min: number, max: number) =>
  z.preprocess((value) => (value === "" || value === null ? null : value), z.coerce.number().min(min).max(max).nullable());

const intakeSchema = z.object({
  health_history: z.string().trim().max(2000),
  baseline: z.string().trim().min(1, "Tell us about your current activity.").max(1000),
  activity_level: z.enum(["low", "some", "active"], { message: "Choose how active you are." }),
  goals: z.string().trim().min(1, "Tell us about your goals.").max(1000),
  days_per_week: z.coerce.number().int().min(1).max(7),
  minutes_per_session: z.coerce.number().int().min(5).max(120),
  current_weight_lbs: optionalNumber(50, 1000),
  goal_weight_lbs: optionalNumber(50, 1000),
  goal_weeks: optionalNumber(1, 520),
});

function readAnswers(formData: FormData) {
  return {
    health_history: String(formData.get("health_history") ?? ""),
    baseline: String(formData.get("baseline") ?? ""),
    activity_level: String(formData.get("activity_level") ?? ""),
    goals: String(formData.get("goals") ?? ""),
    days_per_week: String(formData.get("days_per_week") ?? ""),
    minutes_per_session: String(formData.get("minutes_per_session") ?? ""),
    current_weight_lbs: String(formData.get("current_weight_lbs") ?? ""),
    goal_weight_lbs: String(formData.get("goal_weight_lbs") ?? ""),
    goal_weeks: String(formData.get("goal_weeks") ?? ""),
    concerning: formData.getAll("concerning").map(String).filter(isConcerningCondition),
    equipment: formData.getAll("equipment").map(String).slice(0, 10),
    eating_disorder: formData.get("eating_disorder") === "on",
  };
}

// "Save and finish later" keeps the answers as a draft without requiring them all (KAN-34).
export async function saveIntake(_: FormState, formData: FormData): Promise<FormState> {
  const answers = readAnswers(formData);
  const { supabase, userId } = await requireUser();

  if (formData.get("intent") === "draft") {
    const { error } = await supabase.from("intake_drafts").upsert({ user_id: userId, answers, updated_at: new Date().toISOString() });
    if (error) {
      logError("intake.draft_failed", error);
      return { error: "We couldn't save your draft. Please try again." };
    }
    return { saved: "Saved. You can come back and finish any time.", values: answers };
  }

  const parsed = intakeSchema.safeParse(answers);
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Please check the form.", values: answers };
  const data = parsed.data;

  for (const check of [checkWeightGoal(data.current_weight_lbs, data.goal_weight_lbs, data.goal_weeks), checkGoalText(data.goals)]) {
    if (!check.ok) return { error: check.message, values: answers };
  }

  const clearanceNeeded = needsClearance(answers.concerning, data.health_history, await otherConditionTexts(supabase, userId));
  const cleared = clearanceNeeded && formData.get("clearance") === "on";

  const edShown = formData.get("ed_shown") === "1";
  await syncIntakeConditions(supabase, userId, answers.concerning, edShown ? answers.eating_disorder : null);
  const { data: existing } = await supabase.from("intakes").select("eating_disorder").eq("user_id", userId).maybeSingle();

  const { error } = await supabase.from("intakes").upsert({
    user_id: userId,
    ...data,
    concerning: answers.concerning,
    equipment: answers.equipment,
    eating_disorder: edShown ? answers.eating_disorder : (existing?.eating_disorder ?? false),
    clearance_confirmed_at: cleared ? new Date().toISOString() : null,
    updated_at: new Date().toISOString(),
  });
  if (error) {
    logError("intake.save_failed", error);
    return { error: "We couldn't save your answers. Please try again.", values: answers };
  }
  await supabase.from("intake_drafts").delete().eq("user_id", userId);
  // Calorie tracking stays off for anyone who reports an eating disorder history (KAN-19).
  if (edShown && answers.eating_disorder) await supabase.from("profiles").update({ calories_enabled: false }).eq("id", userId);
  revalidatePath("/", "layout");
  redirect(clearanceNeeded && !cleared ? "/intake?clearance=1" : "/");
}
