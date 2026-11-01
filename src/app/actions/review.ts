"use server";

import { revalidatePath } from "next/cache";
import { requireUser } from "@/lib/data/context";
import { logError } from "@/lib/log";

export async function approveExercise(formData: FormData): Promise<void> {
  const { supabase } = await requireUser();
  const { error } = await supabase.rpc("approve_exercise", { p_id: String(formData.get("id") ?? "") });
  if (error) logError("review.approve_failed", error);
  revalidatePath("/review");
}
