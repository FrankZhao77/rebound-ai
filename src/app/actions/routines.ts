"use server";

import { revalidatePath } from "next/cache";
import { NO_QUICK_INPUTS, todaysRules } from "@/lib/coach/checkin";
import { eligibleExercises } from "@/lib/coach/session";
import { loadCoachContext, requireUser, type Db } from "@/lib/data/context";
import { logError } from "@/lib/log";

export type RoutineState = { error?: string; message?: string } | null;

const MAX_EXERCISES = 12;

// Ids the user may put in a routine: approved, not hidden, and within their current rules.
async function allowedIds(supabase: Db, userId: string): Promise<Set<string>> {
  const context = await loadCoachContext(supabase, userId);
  const eligible = eligibleExercises(context.library, {
    blockedTags: context.enforcement.blockedTags,
    blockAllAdditions: context.enforcement.blockAllAdditions,
    equipment: context.intake?.equipment ?? [],
    rehab: context.tracks.includes("rehab"),
    hidden: context.hidden,
    ...todaysRules(NO_QUICK_INPUTS, context.level),
  });
  return new Set(eligible.map((exercise) => exercise.id));
}

function refresh() {
  revalidatePath("/routines");
  revalidatePath("/today");
}

function readName(formData: FormData): string | null {
  const name = String(formData.get("name") ?? "").trim();
  return name.length >= 1 && name.length <= 60 ? name : null;
}

// Routines hold exercise ids only. Doses always come from the reviewed library (KAN-52).
export async function createRoutine(_: RoutineState, formData: FormData): Promise<RoutineState> {
  const name = readName(formData);
  if (!name) return { error: "Give the routine a name of up to 60 characters." };
  const ids = [...new Set(formData.getAll("exercise_ids").map(String))];
  if (ids.length === 0) return { error: "Choose at least one exercise." };
  if (ids.length > MAX_EXERCISES) return { error: `A routine can have up to ${MAX_EXERCISES} exercises.` };

  const { supabase, userId } = await requireUser();
  const allowed = await allowedIds(supabase, userId);
  if (ids.some((id) => !allowed.has(id))) return { error: "One of those exercises isn't available to you. Please choose again." };

  const { error } = await supabase.from("user_routines").insert({ user_id: userId, name, exercise_ids: ids });
  if (error) {
    logError("routine.create_failed", error);
    return { error: "We couldn't save that routine. Please try again." };
  }
  refresh();
  return { message: `Saved "${name}".` };
}

export async function renameRoutine(_: RoutineState, formData: FormData): Promise<RoutineState> {
  const name = readName(formData);
  if (!name) return { error: "Give the routine a name of up to 60 characters." };
  const { supabase } = await requireUser();
  const { error } = await supabase.from("user_routines").update({ name, updated_at: new Date().toISOString() }).eq("id", String(formData.get("id") ?? ""));
  if (error) return { error: "We couldn't rename it. Please try again." };
  refresh();
  return { message: "Renamed." };
}

// Moves one exercise up or down, or removes it. A routine always keeps at least one exercise.
export async function editRoutineOrder(formData: FormData): Promise<void> {
  const id = String(formData.get("id") ?? "");
  const index = Number(formData.get("index"));
  const action = String(formData.get("action") ?? "");
  const { supabase } = await requireUser();
  const { data: routine } = await supabase.from("user_routines").select("exercise_ids").eq("id", id).maybeSingle();
  if (!routine || !Number.isInteger(index)) return;
  const ids = [...(routine.exercise_ids as string[])];
  if (index < 0 || index >= ids.length) return;

  if (action === "up" && index > 0) [ids[index - 1], ids[index]] = [ids[index]!, ids[index - 1]!];
  else if (action === "down" && index < ids.length - 1) [ids[index + 1], ids[index]] = [ids[index]!, ids[index + 1]!];
  else if (action === "remove" && ids.length > 1) ids.splice(index, 1);
  else return;

  await supabase.from("user_routines").update({ exercise_ids: ids, updated_at: new Date().toISOString() }).eq("id", id);
  refresh();
}

export async function deleteRoutine(formData: FormData): Promise<void> {
  const { supabase } = await requireUser();
  await supabase.from("user_routines").delete().eq("id", String(formData.get("id") ?? ""));
  refresh();
}
