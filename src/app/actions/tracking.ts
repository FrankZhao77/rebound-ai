"use server";

import { revalidatePath } from "next/cache";
import { requireUser } from "@/lib/data/context";
import { logError } from "@/lib/log";

export type TrackingState = { error?: string } | null;

function isDate(value: string): boolean {
  return /^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(Date.parse(value));
}

export async function addWeight(_: TrackingState, formData: FormData): Promise<TrackingState> {
  const weight = Number(formData.get("weight_lbs"));
  const loggedOn = String(formData.get("logged_on") ?? "");
  if (!Number.isFinite(weight) || weight < 50 || weight > 1000) return { error: "Enter a weight between 50 and 1,000 pounds." };
  if (!isDate(loggedOn)) return { error: "Choose a date." };
  const { supabase, userId } = await requireUser();
  const { error } = await supabase.from("weight_logs").insert({ user_id: userId, weight_lbs: Math.round(weight * 10) / 10, logged_on: loggedOn });
  if (error) {
    logError("weight.save_failed", error);
    return { error: "We couldn't save that. Please try again." };
  }
  revalidatePath("/progress");
  return null;
}

export async function deleteWeight(formData: FormData): Promise<void> {
  const { supabase } = await requireUser();
  await supabase.from("weight_logs").delete().eq("id", String(formData.get("id") ?? ""));
  revalidatePath("/progress");
}

// The database refuses food logs unless tracking is on and no eating disorder history is reported.
export async function addFood(_: TrackingState, formData: FormData): Promise<TrackingState> {
  const name = String(formData.get("name") ?? "").trim();
  const calories = Number(formData.get("calories"));
  const loggedOn = String(formData.get("logged_on") ?? "");
  if (name.length < 1 || name.length > 120) return { error: "Enter what you ate." };
  if (!Number.isInteger(calories) || calories < 0 || calories > 5000) return { error: "Enter calories as a whole number up to 5,000." };
  if (!isDate(loggedOn)) return { error: "Choose a date." };
  const { supabase, userId } = await requireUser();
  const { error } = await supabase.from("food_logs").insert({ user_id: userId, name, calories, logged_on: loggedOn });
  if (error) {
    logError("food.save_failed", error);
    return { error: "Calorie tracking is off, so this wasn't saved. You can turn it on in Settings." };
  }
  revalidatePath("/food");
  return null;
}

export async function deleteFood(formData: FormData): Promise<void> {
  const { supabase } = await requireUser();
  await supabase.from("food_logs").delete().eq("id", String(formData.get("id") ?? ""));
  revalidatePath("/food");
}
