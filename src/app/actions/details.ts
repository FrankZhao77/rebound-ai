"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireUser } from "@/lib/data/context";
import { logError } from "@/lib/log";

export type DetailsState = { error?: string; message?: string } | null;

// Every field is optional. Blank fields are stored as empty, never as a guess.
const text = (max: number) => z.preprocess((value) => (typeof value === "string" && value.trim() ? value.trim() : null), z.string().max(max).nullable());

const detailsSchema = z.object({
  full_name: text(120),
  preferred_name: text(60),
  date_of_birth: z.preprocess(
    (value) => (value === "" || value === null ? null : value),
    z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine((value) => value >= "1900-01-01" && value <= new Date().toISOString().slice(0, 10), "Check the date of birth.").nullable(),
  ),
  sex: text(40),
  phone: text(30),
  address: text(300),
  preferred_language: text(40),
  allergies: text(500),
  emergency_name: text(120),
  emergency_relationship: text(60),
  emergency_phone: text(30),
  clinician_name: text(120),
  clinic_name: text(120),
  clinician_phone: text(30),
});

// Personal details are a record only (KAN-53): nothing here is logged or sent to the AI.
export async function saveDetails(_: DetailsState, formData: FormData): Promise<DetailsState> {
  const parsed = detailsSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { error: parsed.error.issues[0]?.message === "Check the date of birth." ? "Check the date of birth." : "One of the fields is too long. Please shorten it." };
  const { supabase, userId } = await requireUser();
  const { error } = await supabase.from("personal_details").upsert({
    user_id: userId,
    ...parsed.data,
    include_in_summary: formData.get("include_in_summary") === "on",
    updated_at: new Date().toISOString(),
  });
  if (error) {
    logError("details.save_failed", error);
    return { error: "We couldn't save your details. Please try again." };
  }
  revalidatePath("/profile");
  revalidatePath("/progress/summary");
  return { message: "Saved." };
}
