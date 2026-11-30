"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireUser, type Db } from "@/lib/data/context";
import { logError } from "@/lib/log";
import { conditionLabel, historyLooksConcerning, isConcerningCondition, EATING_DISORDER } from "@/lib/safety/concerning";

export type ProfileState = { error?: string; message?: string } | null;

const optionalDate = z.preprocess(
  (value) => (value === "" || value === null ? null : value),
  z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable(),
);
const optionalText = (max: number) => z.preprocess((value) => (typeof value === "string" && value.trim() ? value.trim() : null), z.string().max(max).nullable());

function refresh() {
  revalidatePath("/profile");
  revalidatePath("/today");
}

// A user-added condition that sounds concerning needs fresh clearance, like an intake answer does.
async function requireClearanceIfConcerning(supabase: Db, userId: string, kind: string | null, text: string) {
  if (kind === null && historyLooksConcerning(text)) {
    await supabase.from("intakes").update({ clearance_confirmed_at: null }).eq("user_id", userId);
  }
}

const conditionSchema = z.object({
  kind: z.preprocess((value) => (value === "" || value === "other" ? null : value), z.string().nullable()),
  name: optionalText(120),
  since: optionalDate,
  note: optionalText(500),
});

export async function addCondition(_: ProfileState, formData: FormData): Promise<ProfileState> {
  const parsed = conditionSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { error: "Check the date and keep notes under 500 characters." };
  const { kind, since, note } = parsed.data;
  if (kind !== null && kind !== EATING_DISORDER.id && !isConcerningCondition(kind)) return { error: "Choose a condition from the list." };
  const name = kind ? conditionLabel(kind)! : parsed.data.name;
  if (!name) return { error: "Enter the condition's name." };

  const { supabase, userId } = await requireUser();
  const { data: intake } = await supabase.from("intakes").select("user_id").eq("user_id", userId).maybeSingle();
  if (!intake) return { error: "Complete your details first." };
  if (kind) {
    const { data: duplicate } = await supabase.from("conditions").select("id").eq("user_id", userId).eq("kind", kind).eq("status", "current").maybeSingle();
    if (duplicate) return { error: "That condition is already on your list." };
  }
  const { error } = await supabase.from("conditions").insert({ user_id: userId, kind, name, since, note });
  if (error) {
    logError("condition.add_failed", error);
    return { error: "We couldn't add that condition. Please try again." };
  }
  await requireClearanceIfConcerning(supabase, userId, kind, `${name} ${note ?? ""}`);
  refresh();
  return { message: "Added." };
}

export async function updateCondition(_: ProfileState, formData: FormData): Promise<ProfileState> {
  const parsed = conditionSchema.omit({ kind: true }).safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { error: "Check the date and keep notes under 500 characters." };
  const id = String(formData.get("id") ?? "");
  const { supabase, userId } = await requireUser();
  const { data: row } = await supabase.from("conditions").select("kind, name, note, status").eq("id", id).maybeSingle();
  if (!row) return { error: "We couldn't find that condition." };
  // Intake conditions keep their standard name, so their safety meaning can't drift.
  const name = row.kind ? row.name : parsed.data.name;
  if (!name) return { error: "Enter the condition's name." };

  const { error } = await supabase
    .from("conditions")
    .update({ name, since: parsed.data.since, note: parsed.data.note, updated_at: new Date().toISOString() })
    .eq("id", id);
  if (error) {
    logError("condition.update_failed", error);
    return { error: "We couldn't save that. Please try again." };
  }
  const before = `${row.name} ${row.note ?? ""}`;
  const after = `${name} ${parsed.data.note ?? ""}`;
  if (row.status === "current" && !historyLooksConcerning(before)) await requireClearanceIfConcerning(supabase, userId, row.kind, after);
  refresh();
  return { message: "Saved." };
}

// Marking a condition as past only changes this list. It never touches the clinician's plan.
export async function setConditionStatus(formData: FormData): Promise<void> {
  const id = String(formData.get("id") ?? "");
  const status = formData.get("status") === "past" ? "past" : "current";
  const { supabase, userId } = await requireUser();
  const { data: row } = await supabase.from("conditions").select("kind, name, note").eq("id", id).maybeSingle();
  if (!row) return;
  await supabase.from("conditions").update({ status, updated_at: new Date().toISOString() }).eq("id", id);
  if (status === "current") await requireClearanceIfConcerning(supabase, userId, row.kind, `${row.name} ${row.note ?? ""}`);
  refresh();
}

export async function deleteCondition(formData: FormData): Promise<void> {
  const { supabase } = await requireUser();
  await supabase.from("conditions").delete().eq("id", String(formData.get("id") ?? ""));
  refresh();
}

export async function confirmClearance(formData: FormData): Promise<void> {
  if (formData.get("clearance") !== "on") return;
  const { supabase, userId } = await requireUser();
  await supabase.from("intakes").update({ clearance_confirmed_at: new Date().toISOString() }).eq("user_id", userId);
  refresh();
}

const medicationSchema = z.object({
  name: optionalText(120),
  dose: optionalText(80),
  frequency: optionalText(80),
  started_on: optionalDate,
  note: optionalText(500),
});

// Medications are stored and shown, nothing more (KAN-47). Nothing here is logged or sent to the AI.
export async function saveMedication(_: ProfileState, formData: FormData): Promise<ProfileState> {
  const parsed = medicationSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { error: "Check the date and keep each field short." };
  if (!parsed.data.name) return { error: "Enter the medication's name." };
  const id = String(formData.get("id") ?? "");
  const { supabase, userId } = await requireUser();
  const row = { ...parsed.data, updated_at: new Date().toISOString() };
  const { error } = id
    ? await supabase.from("medications").update(row).eq("id", id)
    : await supabase.from("medications").insert({ ...row, user_id: userId });
  if (error) {
    logError("medication.save_failed", error);
    return { error: "We couldn't save that. Please try again." };
  }
  revalidatePath("/profile");
  return { message: id ? "Saved." : "Added." };
}

export async function deleteMedication(formData: FormData): Promise<void> {
  const { supabase } = await requireUser();
  await supabase.from("medications").delete().eq("id", String(formData.get("id") ?? ""));
  revalidatePath("/profile");
}

export async function setMedicationsInSummary(formData: FormData): Promise<void> {
  const { supabase, userId } = await requireUser();
  await supabase.from("profiles").update({ include_medications_in_summary: formData.get("include") === "on" }).eq("id", userId);
  revalidatePath("/profile");
  revalidatePath("/progress/summary");
}
