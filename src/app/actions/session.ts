"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { todaysRules } from "@/lib/coach/checkin";
import { eligibleExercises, swapOptions, toSessionItem } from "@/lib/coach/session";
import type { SessionItem } from "@/lib/coach/types";
import { loadCoachContext, requireUser, type Db } from "@/lib/data/context";
import { logError, logEvent } from "@/lib/log";
import { isOverPainLimit } from "@/lib/safety/pain";

export type LogState = { error?: string; saved?: boolean } | null;

const STATUSES = ["done", "skipped", "modified"];

function readScore(value: FormDataEntryValue | null, min: number, max: number): number | null | "bad" {
  if (value === null || value === "") return null;
  const score = Number(value);
  return Number.isInteger(score) && score >= min && score <= max ? score : "bad";
}

async function stopForPain(supabase: Db, userId: string, sessionId: string) {
  await supabase.from("sessions").update({ status: "stopped", stopped_reason: "pain_limit" }).eq("id", sessionId);
  await supabase.from("safety_events").insert({ user_id: userId, kind: "pain_limit", rule_codes: [], session_id: sessionId });
  logEvent("safety_event", { kind: "pain_limit" });
}

async function markCompleteIfDone(supabase: Db, sessionId: string, items: SessionItem[]) {
  const { data } = await supabase.from("exercise_logs").select("item_key").eq("session_id", sessionId);
  const logged = new Set((data ?? []).map((row) => row.item_key));
  if (items.every((item) => logged.has(item.key))) {
    await supabase.from("sessions").update({ status: "complete" }).eq("id", sessionId);
  }
}

// Saves or edits one exercise's log (KAN-22, KAN-39). Each save is kept straight away, so an
// interrupted session keeps its progress.
export async function logExercise(_: LogState, formData: FormData): Promise<LogState> {
  const sessionId = String(formData.get("session_id") ?? "");
  const key = String(formData.get("item_key") ?? "");
  const status = String(formData.get("status") ?? "");
  const pain = readScore(formData.get("pain"), 0, 10);
  const effort = readScore(formData.get("effort"), 1, 10);
  const note = String(formData.get("note") ?? "").trim();

  if (!STATUSES.includes(status)) return { error: "Choose done, modified or skipped." };
  if (pain === "bad") return { error: "Pain must be from 0 to 10." };
  if (effort === "bad") return { error: "Effort must be from 1 to 10." };
  if (note.length > 500) return { error: "Keep notes under 500 characters." };

  const { supabase, userId } = await requireUser();
  const { data: session } = await supabase.from("sessions").select("*").eq("id", sessionId).maybeSingle();
  if (!session) return { error: "We couldn't find this session." };
  if (session.status === "stopped") return { error: "This session has been stopped." };

  const items = session.items as SessionItem[];
  const item = items.find((candidate) => candidate.key === key);
  if (!item) return { error: "We couldn't find this exercise." };

  const now = new Date().toISOString();
  const { data: existing } = await supabase.from("exercise_logs").select("id").eq("session_id", sessionId).eq("item_key", key).maybeSingle();
  const row = { status, pain_score: pain, effort, note: note || null };
  const { error } = existing
    ? await supabase.from("exercise_logs").update({ ...row, updated_at: now }).eq("id", existing.id)
    : await supabase.from("exercise_logs").insert({ ...row, user_id: userId, session_id: sessionId, item_key: key, item_name: item.name, logged_at: now });
  if (error) {
    logError("log.save_failed", error);
    return { error: "We couldn't save that. Please try again." };
  }

  const context = await loadCoachContext(supabase, userId);
  if (isOverPainLimit(pain, context.enforcement.painLimit)) await stopForPain(supabase, userId, sessionId);
  else await markCompleteIfDone(supabase, sessionId, items);

  revalidatePath(`/session/${sessionId}`);
  revalidatePath("/profile");
  return { saved: true };
}

// Replaces an exercise with a checked alternative (KAN-15). "It hurt" counts as pain feedback.
export async function swapExercise(_: LogState, formData: FormData): Promise<LogState> {
  const sessionId = String(formData.get("session_id") ?? "");
  const key = String(formData.get("item_key") ?? "");
  const replacementId = String(formData.get("replacement") ?? "");
  const hurt = formData.get("reason") === "hurt";
  const pain = readScore(formData.get("pain"), 0, 10);
  if (pain === "bad") return { error: "Pain must be from 0 to 10." };
  if (hurt && pain === null) return { error: "Rate the pain from 0 to 10 so we can check it's safe to go on." };

  const { supabase, userId } = await requireUser();
  const { data: session } = await supabase.from("sessions").select("*").eq("id", sessionId).maybeSingle();
  if (!session || session.status === "stopped") return { error: "This session can't be changed." };
  const items = session.items as SessionItem[];
  const index = items.findIndex((candidate) => candidate.key === key);
  const original = items[index];
  if (!original || original.source !== "library") return { error: "Only app exercises can be swapped." };

  const context = await loadCoachContext(supabase, userId);
  await supabase.from("exercise_logs").upsert(
    {
      user_id: userId,
      session_id: sessionId,
      item_key: key,
      item_name: original.name,
      status: "swapped",
      pain_score: pain,
      note: hurt ? "Swapped because it hurt" : "Swapped because I couldn't do it",
      logged_at: new Date().toISOString(),
    },
    { onConflict: "session_id,item_key" },
  );
  if (hurt) {
    await supabase.from("safety_events").insert({ user_id: userId, kind: "swap_pain", rule_codes: [original.exerciseId], session_id: sessionId });
    if (isOverPainLimit(pain, context.enforcement.painLimit)) {
      await stopForPain(supabase, userId, sessionId);
      revalidatePath(`/session/${sessionId}`);
      return null;
    }
  }

  // The replacement is checked again here, so a stale or edited form can't add anything unsafe.
  const rules = todaysRules({ minutes: null, energy: null, soreness: null, pain: null, keepEasy: false }, session.level ?? context.level);
  const eligible = eligibleExercises(context.library, {
    blockedTags: context.enforcement.blockedTags,
    blockAllAdditions: context.enforcement.blockAllAdditions,
    equipment: context.intake?.equipment ?? [],
    rehab: context.tracks.includes("rehab"),
    hidden: context.hidden,
    ...rules,
  });
  const inSession = items.flatMap((candidate) => (candidate.source === "library" ? [candidate.exerciseId] : []));
  const replacement = swapOptions(original, context.library, eligible, inSession).find((option) => option.id === replacementId);

  const nextItems = [...items];
  if (replacement) nextItems.splice(index + 1, 0, toSessionItem(replacement, original.isAddition));
  await supabase.from("sessions").update({ items: nextItems }).eq("id", sessionId);
  await markCompleteIfDone(supabase, sessionId, nextItems);
  revalidatePath(`/session/${sessionId}`);
  return replacement || !replacementId ? null : { error: "That alternative isn't available any more, so we skipped it." };
}

// Ends today's session early or once the user is done (the finish button). Exercises the user
// didn't log stay unlogged, so history doesn't claim they were done or skipped.
export async function finishSession(formData: FormData): Promise<void> {
  const sessionId = String(formData.get("session_id") ?? "");
  const { supabase } = await requireUser();
  const { error } = await supabase.from("sessions").update({ status: "complete" }).eq("id", sessionId).eq("status", "active");
  if (error) logError("session.finish_failed", error);
  revalidatePath(`/session/${sessionId}`);
  revalidatePath("/profile");
  revalidatePath("/today");
  redirect("/profile?tab=progress");
}
