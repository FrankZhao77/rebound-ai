"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { requireUser } from "@/lib/data/context";
import { logError } from "@/lib/log";
import { isConcerningCondition, needsClearance } from "@/lib/safety/concerning";

export type FormState = { error?: string } | null;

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

const intakeSchema = z.object({
  health_history: z.string().trim().max(2000),
  baseline: z.string().trim().min(1, "Tell us about your current activity.").max(1000),
  goals: z.string().trim().min(1, "Tell us about your goals.").max(1000),
  days_per_week: z.coerce.number().int().min(1).max(7),
  minutes_per_session: z.coerce.number().int().min(5).max(120),
});

export async function saveIntake(_: FormState, formData: FormData): Promise<FormState> {
  const parsed = intakeSchema.safeParse({
    health_history: formData.get("health_history") ?? "",
    baseline: formData.get("baseline") ?? "",
    goals: formData.get("goals") ?? "",
    days_per_week: formData.get("days_per_week"),
    minutes_per_session: formData.get("minutes_per_session"),
  });
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Please check the form." };

  const concerning = formData.getAll("concerning").map(String).filter(isConcerningCondition);
  const equipment = formData.getAll("equipment").map(String).slice(0, 10);
  const clearanceNeeded = needsClearance(concerning, parsed.data.health_history);
  const cleared = clearanceNeeded && formData.get("clearance") === "on";

  const { supabase, userId } = await requireUser();
  const { error } = await supabase.from("intakes").upsert({
    user_id: userId,
    ...parsed.data,
    concerning,
    equipment,
    clearance_confirmed_at: cleared ? new Date().toISOString() : null,
    updated_at: new Date().toISOString(),
  });
  if (error) {
    logError("intake.save_failed", error);
    return { error: "We couldn't save your answers. Please try again." };
  }
  revalidatePath("/", "layout");
  redirect(clearanceNeeded && !cleared ? "/intake?clearance=1" : "/");
}
