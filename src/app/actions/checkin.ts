"use server";

import { redirect } from "next/navigation";
import { aiFailureMessage, callForUser } from "@/lib/ai/client";
import { SELECTION_INSTRUCTIONS, selectionInput, selectionSchema } from "@/lib/ai/prompts";
import { runCheckin } from "@/lib/coach/checkin";
import type { LibraryExercise } from "@/lib/coach/types";
import { getEnforcement, getProfile, requireUser } from "@/lib/data/context";
import { logError, logEvent } from "@/lib/log";
import { needsClearance } from "@/lib/safety/concerning";
import { GENERIC_SCOPE_REPLY, scopeReplies } from "@/lib/safety/scope";
import { URGENT_RULES, urgentNeedsCrisisLine } from "@/lib/safety/urgent";

export type CheckinResult =
  | { type: "error"; message: string }
  | { type: "urgent"; labels: string[]; crisisLine: boolean }
  | { type: "pain"; score: number; limit: number; fromClinician: boolean }
  | { type: "scope"; replies: string[] }
  | { type: "blocked"; reason: "needs_intake" | "needs_clearance" | "needs_plan" | "library_empty" }
  | { type: "no_session"; metNames: string[] }
  | null;

export async function submitCheckin(_: CheckinResult, formData: FormData): Promise<CheckinResult> {
  const text = String(formData.get("body") ?? "").trim();
  if (text.length < 3) return { type: "error", message: "Tell us how you're feeling today first." };
  if (text.length > 2000) return { type: "error", message: "Please keep your check-in under 2,000 characters." };

  const { supabase, userId } = await requireUser();
  const week = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000).toISOString();

  const [profile, enforcement, intakeResult, libraryResult, logsResult] = await Promise.all([
    getProfile(supabase, userId),
    getEnforcement(supabase, userId),
    supabase.from("intakes").select("*").eq("user_id", userId).maybeSingle(),
    // Reviewers can read pending entries too, so approval is always checked here as well.
    supabase.from("exercises").select("*").eq("status", "approved"),
    supabase.from("exercise_logs").select("item_key").eq("user_id", userId).eq("status", "done").like("item_key", "rx:%").gte("logged_at", week),
  ]);

  const doneThisWeek: Record<string, number> = {};
  for (const row of logsResult.data ?? []) {
    doneThisWeek[row.item_key] = (doneThisWeek[row.item_key] ?? 0) + 1;
  }

  const intake = intakeResult.data;
  const outcome = await runCheckin(
    {
      text,
      tracks: profile.tracks,
      enforcement,
      library: (libraryResult.data ?? []) as LibraryExercise[],
      doneThisWeek,
      intake: intake
        ? {
            equipment: intake.equipment,
            minutesPerSession: intake.minutes_per_session,
            clearanceRequired: needsClearance(intake.concerning, intake.health_history),
            clearanceConfirmed: intake.clearance_confirmed_at !== null,
          }
        : null,
    },
    async ({ text: body, candidates, maxMinutes }) =>
      callForUser(userId, {
        kind: "select_session",
        instructions: SELECTION_INSTRUCTIONS,
        input: selectionInput(body, candidates, maxMinutes),
        schema: selectionSchema,
        schemaName: "session_selection",
        maxOutputTokens: 2000,
      }),
  );

  const { data: checkin, error: checkinError } = await supabase
    .from("checkins")
    .insert({
      user_id: userId,
      body: text,
      outcome: outcome.kind,
      minutes: outcome.kind === "session" ? outcome.minutes : null,
      pain_score: outcome.kind === "pain_flag" ? outcome.score : outcome.kind === "session" ? outcome.painScore : null,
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
        labels: URGENT_RULES.filter((rule) => outcome.codes.includes(rule.code)).map((rule) => rule.label),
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
      return { type: "blocked", reason: outcome.kind };
    case "no_compliant_session":
      await recordEvent("no_compliant_session", []);
      return { type: "no_session", metNames: [] };
    case "plan_met":
      return { type: "no_session", metNames: outcome.metNames };
    case "ai_failed":
      logEvent("checkin.ai_failed", { reason: outcome.reason });
      return { type: "error", message: aiFailureMessage(outcome.reason) };
    case "session": {
      const { data: session, error } = await supabase
        .from("sessions")
        .insert({
          user_id: userId,
          checkin_id: checkin?.id ?? null,
          focus: outcome.focus,
          minutes: outcome.minutes,
          items: outcome.items,
        })
        .select("id")
        .single();
      if (error || !session) {
        logError("session.save_failed", error);
        return { type: "error", message: "We couldn't save your session. Please try again." };
      }
      if (outcome.removedIds.length > 0) await recordEvent("restriction_violation", [], session.id);
      redirect(`/session/${session.id}${outcome.metNames.length > 0 ? "?met=1" : ""}`);
    }
  }
}
