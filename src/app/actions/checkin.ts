"use server";

import { redirect } from "next/navigation";
import { ROUTINES } from "../../../content/routines";
import { aiFailureMessage, callForUser } from "@/lib/ai/client";
import { SELECTION_INSTRUCTIONS, selectionInput, selectionSchema } from "@/lib/ai/prompts";
import { runCheckin, type CheckinMode, type QuickInputs } from "@/lib/coach/checkin";
import type { SessionItem } from "@/lib/coach/types";
import { loadCoachContext, requireUser } from "@/lib/data/context";
import { logError, logEvent } from "@/lib/log";
import { GENERIC_SCOPE_REPLY, scopeReplies } from "@/lib/safety/scope";
import { URGENT_RULES, urgentNeedsCrisisLine } from "@/lib/safety/urgent";

export type CheckinResult =
  | { type: "error"; message: string }
  | { type: "ai_failed"; message: string; routines: { id: string; name: string }[]; canRepeat: boolean }
  | { type: "followup"; missing: ("minutes" | "pain")[] }
  | { type: "urgent"; labels: string[]; crisisLine: boolean }
  | { type: "pain"; score: number; limit: number; fromClinician: boolean }
  | { type: "scope"; replies: string[] }
  | { type: "blocked"; reason: "needs_intake" | "needs_clearance" | "needs_plan" | "library_empty" | "all_hidden" }
  | { type: "no_session"; metNames: string[] }
  | null;

const ENERGY = ["low", "ok", "high"] as const;
const SORENESS = ["none", "mild", "moderate", "high"] as const;

function pick<T extends string>(value: FormDataEntryValue | null, options: readonly T[]): T | null {
  return options.includes(value as T) ? (value as T) : null;
}

function readQuick(formData: FormData): QuickInputs {
  const minutes = Number(formData.get("minutes"));
  const painRaw = formData.get("pain");
  const pain = painRaw === null || painRaw === "" ? null : Number(painRaw);
  return {
    minutes: Number.isInteger(minutes) && minutes >= 1 && minutes <= 120 ? minutes : null,
    energy: pick(formData.get("energy"), ENERGY),
    soreness: pick(formData.get("soreness"), SORENESS),
    pain: pain !== null && Number.isInteger(pain) && pain >= 0 && pain <= 10 ? pain : null,
    keepEasy: formData.get("keep_easy") === "on",
  };
}

export async function submitCheckin(_: CheckinResult, formData: FormData): Promise<CheckinResult> {
  const text = String(formData.get("body") ?? "").trim();
  const quick = readQuick(formData);
  const hasQuick = quick.minutes !== null || quick.energy !== null || quick.soreness !== null || quick.pain !== null;
  // A saved routine needs no answers, but any given are still screened.
  if (text.length < 3 && !hasQuick && !String(formData.get("mode") ?? "").startsWith("mine:")) return { type: "error", message: "Tell us how you're feeling, or tap a few quick answers first." };
  if (text.length > 2000) return { type: "error", message: "Please keep your check-in under 2,000 characters." };

  const { supabase, userId } = await requireUser();
  const context = await loadCoachContext(supabase, userId);

  const modeField = String(formData.get("mode") ?? "coach");
  let mode: CheckinMode = { kind: "coach" };
  if (modeField === "repeat") {
    const { data: last } = await supabase.from("sessions").select("items").eq("user_id", userId).order("created_at", { ascending: false }).limit(1).maybeSingle();
    const ids = ((last?.items ?? []) as SessionItem[]).flatMap((item) => (item.source === "library" ? [item.exerciseId] : []));
    mode = { kind: "routine", source: "repeat", name: "Your last session, rechecked against today's limits", exerciseIds: ids };
  } else if (modeField.startsWith("routine:")) {
    const routine = ROUTINES.find((candidate) => `routine:${candidate.id}` === modeField);
    if (routine) mode = { kind: "routine", source: "fallback", name: routine.name, exerciseIds: routine.exerciseIds };
  } else if (modeField.startsWith("mine:")) {
    // The user's own routine (KAN-52). Access rules make sure it's theirs.
    const { data: routine } = await supabase.from("user_routines").select("name, exercise_ids").eq("id", modeField.slice(5)).maybeSingle();
    if (!routine) return { type: "error", message: "We couldn't find that routine. Please choose again." };
    mode = { kind: "routine", source: "routine", name: routine.name, exerciseIds: routine.exercise_ids };
  }

  const outcome = await runCheckin(
    { ...context, text, quick, mode, followupAsked: formData.get("followup_asked") === "1" },
    async ({ text: body, candidates, maxMinutes, favorites }) =>
      callForUser(userId, {
        kind: "select_session",
        instructions: SELECTION_INSTRUCTIONS,
        input: selectionInput(body, candidates, maxMinutes, favorites),
        schema: selectionSchema,
        schemaName: "session_selection",
        maxOutputTokens: 2000,
      }),
  );

  if (outcome.kind === "needs_followup") return { type: "followup", missing: outcome.missing };

  const { data: checkin, error: checkinError } = await supabase
    .from("checkins")
    .insert({
      user_id: userId,
      body: text,
      outcome: outcome.kind,
      energy: quick.energy,
      soreness: quick.soreness,
      keep_easy: quick.keepEasy,
      minutes: outcome.kind === "session" ? outcome.minutes : quick.minutes,
      pain_score: outcome.kind === "pain_flag" ? outcome.score : outcome.kind === "session" ? outcome.painScore : quick.pain,
    })
    .select("id")
    .single();
  if (checkinError) logError("checkin.save_failed", checkinError);

  const recordEvent = async (kind: string, ruleCodes: string[], sessionId?: string) => {
    const { error } = await supabase
      .from("safety_events")
      .insert({ user_id: userId, kind, rule_codes: ruleCodes, session_id: sessionId ?? null });
    if (error) logError("safety_event.save_failed", error);
    logEvent("safety_event", { kind });
  };

  switch (outcome.kind) {
    case "urgent":
      await recordEvent("urgent", outcome.codes);
      return {
        type: "urgent",
        labels: [
          ...URGENT_RULES.filter((rule) => outcome.codes.includes(rule.code)).map((rule) => rule.label),
          ...(outcome.codes.includes("reviewer_phrase") ? ["A symptom on the reviewer's list"] : []),
        ],
        crisisLine: urgentNeedsCrisisLine(outcome.codes),
      };
    case "pain_flag":
      await recordEvent("pain_limit", []);
      return { type: "pain", score: outcome.score, limit: outcome.limit, fromClinician: outcome.fromClinician };
    case "out_of_scope": {
      await recordEvent("out_of_scope", outcome.codes);
      const replies = scopeReplies(outcome.codes);
      return { type: "scope", replies: replies.length > 0 ? replies : [GENERIC_SCOPE_REPLY] };
    }
    case "needs_intake":
    case "needs_clearance":
    case "needs_plan":
    case "library_empty":
    case "all_hidden":
      return { type: "blocked", reason: outcome.kind };
    case "no_compliant_session":
      await recordEvent("no_compliant_session", []);
      return { type: "no_session", metNames: [] };
    case "plan_met":
      return { type: "no_session", metNames: outcome.metNames };
    case "ai_failed": {
      logEvent("checkin.ai_failed", { reason: outcome.reason });
      const { count } = await supabase.from("sessions").select("id", { count: "exact", head: true }).eq("user_id", userId);
      return {
        type: "ai_failed",
        message: aiFailureMessage(outcome.reason),
        routines: ROUTINES.map((routine) => ({ id: routine.id, name: routine.name })),
        canRepeat: (count ?? 0) > 0,
      };
    }
    case "session": {
      const { data: session, error } = await supabase
        .from("sessions")
        .insert({
          user_id: userId,
          checkin_id: checkin?.id ?? null,
          focus: outcome.focus,
          minutes: outcome.minutes,
          items: outcome.items,
          kind: outcome.source,
          reason: outcome.reason,
          level: outcome.level,
        })
        .select("id")
        .single();
      if (error || !session) {
        logError("session.save_failed", error);
        return { type: "error", message: "We couldn't save your session. Please try again." };
      }
      // Exercise ids only, so the dashboard can show what was blocked without health details.
      if (outcome.removedIds.length > 0) await recordEvent("restriction_violation", outcome.removedIds.slice(0, 10), session.id);
      redirect(`/session/${session.id}${outcome.metNames.length > 0 ? "?met=1" : ""}`);
    }
  }
}
