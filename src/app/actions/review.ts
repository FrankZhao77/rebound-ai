"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { isReviewer, requireUser } from "@/lib/data/context";
import { logError } from "@/lib/log";
import { MOVEMENT_TAG_IDS } from "@/lib/safety/tags";

export type ReviewState = { error?: string; message?: string } | null;

export async function approveExercise(formData: FormData): Promise<void> {
  const { supabase } = await requireUser();
  const { error } = await supabase.rpc("approve_exercise", { p_id: String(formData.get("id") ?? "") });
  if (error) logError("review.approve_failed", error);
  revalidatePath("/review");
}

// Withdrawn entries drop out of every future session at once (KAN-40).
export async function withdrawExercise(formData: FormData): Promise<void> {
  const { supabase } = await requireUser();
  const { error } = await supabase.rpc("withdraw_exercise", { p_id: String(formData.get("id") ?? "") });
  if (error) logError("review.withdraw_failed", error);
  revalidatePath("/review");
}

const lines = (value: FormDataEntryValue | null) =>
  String(value ?? "").split("\n").map((line) => line.trim()).filter(Boolean);

const editSchema = z.object({
  name: z.string().trim().min(2).max(80),
  dose: z.string().trim().min(2).max(120),
  minutes: z.coerce.number().int().min(1).max(30),
  level: z.coerce.number().int().min(1).max(3),
  steps: z.array(z.string().max(200)).min(1).max(8),
  easier: z.string().trim().min(2).max(200),
  stop_when: z.string().trim().min(2).max(200),
  contraindications: z.array(z.string().max(160)).min(1).max(8),
  movement_tags: z.array(z.enum(MOVEMENT_TAG_IDS)),
});

export async function editExercise(_: ReviewState, formData: FormData): Promise<ReviewState> {
  const parsed = editSchema.safeParse({
    name: formData.get("name"),
    dose: formData.get("dose"),
    minutes: formData.get("minutes"),
    level: formData.get("level"),
    steps: lines(formData.get("steps")),
    easier: formData.get("easier"),
    stop_when: formData.get("stop_when"),
    contraindications: lines(formData.get("contraindications")),
    movement_tags: formData.getAll("movement_tags").map(String),
  });
  if (!parsed.success) return { error: "Every field needs text, with at least one step and one contraindication." };
  const { supabase } = await requireUser();
  const { error } = await supabase.rpc("edit_exercise", { p_id: String(formData.get("id") ?? ""), p_fields: parsed.data });
  if (error) {
    logError("review.edit_failed", error);
    return { error: "We couldn't save this entry." };
  }
  revalidatePath("/review");
  return { message: "Saved as a new version, approved by you." };
}

export async function saveSafetySettings(_: ReviewState, formData: FormData): Promise<ReviewState> {
  const limit = Number(formData.get("default_pain_limit"));
  if (!Number.isInteger(limit) || limit < 2 || limit > 6) return { error: "The default pain limit must be from 2 to 6." };
  const { supabase, email } = await requireUser();
  if (!(await isReviewer(supabase))) return { error: "Only reviewers can change safety rules." };
  const { error } = await supabase
    .from("safety_settings")
    .update({ default_pain_limit: limit, updated_by: email ?? "reviewer", updated_at: new Date().toISOString() })
    .eq("id", 1);
  if (error) {
    logError("review.settings_failed", error);
    return { error: "We couldn't save the setting." };
  }
  revalidatePath("/review");
  return { message: `Default pain limit is now ${limit}/10.` };
}

export async function addUrgentPhrase(_: ReviewState, formData: FormData): Promise<ReviewState> {
  const phrase = String(formData.get("phrase") ?? "").trim().toLowerCase();
  if (phrase.length < 3 || phrase.length > 80) return { error: "Phrases must be 3 to 80 characters." };
  const { supabase, email } = await requireUser();
  const { error } = await supabase.from("urgent_phrases").insert({ phrase, added_by: email ?? "reviewer" });
  if (error) {
    logError("review.phrase_failed", error);
    return { error: error.code === "23505" ? "That phrase is already on the list." : "We couldn't add that phrase." };
  }
  revalidatePath("/review");
  return { message: `Added "${phrase}".` };
}

export async function removeUrgentPhrase(formData: FormData): Promise<void> {
  const { supabase } = await requireUser();
  await supabase.from("urgent_phrases").delete().eq("id", String(formData.get("id") ?? ""));
  revalidatePath("/review");
}
