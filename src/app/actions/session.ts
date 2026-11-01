"use server";

import { revalidatePath } from "next/cache";
import type { SessionItem } from "@/lib/coach/types";
import { getEnforcement, requireUser } from "@/lib/data/context";
import { logError, logEvent } from "@/lib/log";
import { isOverPainLimit } from "@/lib/safety/pain";

export type LogState = { error?: string } | null;

export async function logExercise(_: LogState, formData: FormData): Promise<LogState> {
  const sessionId = String(formData.get("session_id") ?? "");
  const key = String(formData.get("item_key") ?? "");
  const status = String(formData.get("status") ?? "");
  const painRaw = String(formData.get("pain") ?? "");
  const pain = painRaw === "" ? null : Number(painRaw);

  if (status !== "done" && status !== "skipped") return { error: "Choose done or skipped." };
  if (pain !== null && (!Number.isInteger(pain) || pain < 0 || pain > 10)) return { error: "Pain must be from 0 to 10." };

  const { supabase, userId } = await requireUser();
  const { data: session } = await supabase.from("sessions").select("*").eq("id", sessionId).maybeSingle();
  if (!session) return { error: "We couldn't find this session." };
  if (session.status === "stopped") return { error: "This session has been stopped." };

  const items = session.items as SessionItem[];
  const item = items.find((candidate) => candidate.key === key);
  if (!item) return { error: "We couldn't find this exercise." };

  const { error } = await supabase.from("exercise_logs").upsert(
    {
      user_id: userId,
      session_id: sessionId,
      item_key: key,
      item_name: item.name,
      status,
      pain_score: pain,
      logged_at: new Date().toISOString(),
    },
    { onConflict: "session_id,item_key" },
  );
  if (error) {
    logError("log.save_failed", error);
    return { error: "We couldn't save that. Please try again." };
  }

  const enforcement = await getEnforcement(supabase, userId);
  if (isOverPainLimit(pain, enforcement.painLimit)) {
    await supabase.from("sessions").update({ status: "stopped", stopped_reason: "pain_limit" }).eq("id", sessionId);
    await supabase.from("safety_events").insert({ user_id: userId, kind: "pain_limit", rule_codes: [], session_id: sessionId });
    logEvent("safety_event", { kind: "pain_limit" });
  } else {
    const { count } = await supabase
      .from("exercise_logs")
      .select("id", { count: "exact", head: true })
      .eq("session_id", sessionId);
    if (count === items.length) {
      await supabase.from("sessions").update({ status: "complete" }).eq("id", sessionId);
    }
  }

  revalidatePath(`/session/${sessionId}`);
  revalidatePath("/history");
  return null;
}
