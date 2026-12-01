import { redirect } from "next/navigation";
import { belowPrescription, countToday, dailyTarget, DEFAULT_TIME_ZONE, isRestDay } from "@/lib/coach/daily";
import type { LibraryExercise } from "@/lib/coach/types";
import { logError } from "@/lib/log";
import { buildEnforcement, noPlanEnforcement, type Enforcement } from "@/lib/plan/enforcement";
import { planItemsSchema } from "@/lib/plan/types";
import { needsClearance } from "@/lib/safety/concerning";
import { DEFAULT_PAIN_LIMIT } from "@/lib/safety/pain";
import { evaluatePacing, type ActivityLevel, type PacingResult } from "@/lib/safety/pacing";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import { otherConditionTexts } from "./conditions";

export type Db = Awaited<ReturnType<typeof createClient>>;

export async function requireUser() {
  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  const userId = data?.claims?.sub;
  if (!userId) redirect("/login");
  return { supabase, userId, email: typeof data?.claims?.email === "string" ? data.claims.email : null };
}

export async function getProfile(supabase: Db, userId: string) {
  const { data } = await supabase
    .from("profiles")
    .select("tracks, notice_accepted_at, calories_enabled, sessions_per_day, exercise_days")
    .eq("id", userId)
    .maybeSingle();
  return {
    tracks: (data?.tracks ?? []) as string[],
    noticeAcceptedAt: (data?.notice_accepted_at ?? null) as string | null,
    caloriesEnabled: data?.calories_enabled === true,
    sessionsPerDay: (data?.sessions_per_day ?? null) as number | null,
    exerciseDays: (data?.exercise_days ?? null) as number[] | null,
  };
}

// Favorite and hidden exercises (KAN-51).
export async function getExercisePrefs(supabase: Db, userId: string) {
  const { data } = await supabase.from("exercise_prefs").select("exercise_id, pref").eq("user_id", userId);
  const rows = data ?? [];
  return {
    favorites: new Set(rows.filter((row) => row.pref === "favorite").map((row) => row.exercise_id as string)),
    hidden: new Set(rows.filter((row) => row.pref === "hidden").map((row) => row.exercise_id as string)),
  };
}

export async function isReviewer(supabase: Db): Promise<boolean> {
  const { data } = await supabase.rpc("is_reviewer");
  return data === true;
}

export async function getReviewerNames(supabase: Db): Promise<string[]> {
  const { data } = await supabase.rpc("reviewer_names");
  return (data ?? []) as string[];
}

// Reviewer-set rules. If they can't be read, the built-in defaults apply.
export async function getSafetySettings(supabase: Db) {
  const [settings, phrases] = await Promise.all([
    supabase.from("safety_settings").select("default_pain_limit").eq("id", 1).maybeSingle(),
    supabase.from("urgent_phrases").select("phrase"),
  ]);
  return {
    defaultPainLimit: settings.data?.default_pain_limit ?? DEFAULT_PAIN_LIMIT,
    extraUrgentPhrases: (phrases.data ?? []).map((row) => row.phrase as string),
  };
}

// A saved plan that no longer reads correctly fails closed: nothing the app adds is allowed.
export async function getEnforcement(supabase: Db, userId: string, defaultPainLimit = DEFAULT_PAIN_LIMIT): Promise<Enforcement> {
  const { data } = await supabase
    .from("clinician_plans")
    .select("items")
    .eq("user_id", userId)
    .eq("status", "confirmed")
    .maybeSingle();
  if (!data) return noPlanEnforcement(defaultPainLimit);
  const parsed = planItemsSchema.safeParse(data.items);
  if (!parsed.success) {
    return { ...noPlanEnforcement(defaultPainLimit), hasConfirmedPlan: true, blockAllAdditions: true };
  }
  return buildEnforcement(parsed.data, defaultPainLimit);
}

export function todayIso(): string {
  return new Date().toISOString().slice(0, 10);
}

export function planExpired(enforcement: Enforcement): boolean {
  return enforcement.planEndsOn !== null && enforcement.planEndsOn < todayIso();
}

const WEEK_MS = 7 * 24 * 60 * 60 * 1000;

// Works out today's progression level from recent history and saves it if it changed.
export async function getPacing(
  supabase: Db,
  userId: string,
  args: { activity: ActivityLevel; daysPerWeek: number; rehab: boolean; planExpired: boolean },
): Promise<PacingResult> {
  const since = new Date(Date.now() - WEEK_MS).toISOString();
  const [progression, logs, events, checkins] = await Promise.all([
    supabase.from("progression").select("level, changed_at").eq("user_id", userId).maybeSingle(),
    supabase.from("exercise_logs").select("session_id, status, pain_score, effort").eq("user_id", userId).gte("logged_at", since),
    supabase.from("safety_events").select("id").eq("user_id", userId).in("kind", ["pain_limit", "urgent"]).gte("created_at", since),
    supabase.from("checkins").select("soreness").eq("user_id", userId).order("created_at", { ascending: false }).limit(2),
  ]);

  const rows = logs.data ?? [];
  const completed = new Set(rows.filter((row) => row.status === "done" || row.status === "modified").map((row) => row.session_id));
  const pains = rows.map((row) => row.pain_score).filter((score): score is number => score !== null);
  const efforts = rows.map((row) => row.effort).filter((effort): effort is number => effort !== null);

  const result = evaluatePacing({
    current: progression.data ? { level: progression.data.level, changedAt: new Date(progression.data.changed_at) } : null,
    activity: args.activity,
    daysPerWeek: args.daysPerWeek,
    rehab: args.rehab,
    planExpired: args.planExpired,
    now: new Date(),
    history: {
      completedLast7Days: completed.size,
      maxPainLast7Days: pains.length > 0 ? Math.max(...pains) : null,
      averageEffortLast7Days: efforts.length > 0 ? efforts.reduce((sum, effort) => sum + effort, 0) / efforts.length : null,
      flagsLast7Days: events.data?.length ?? 0,
      recentSoreness: (checkins.data ?? []).map((row) => row.soreness as string | null),
    },
  });

  if (result.changed) {
    const { error } = await createAdminClient()
      .from("progression")
      .upsert({ user_id: userId, level: result.level, reason: result.reason, changed_at: new Date().toISOString() });
    if (error) logError("progression.save_failed", error);
  }
  return result;
}

export async function getTimeZone(supabase: Db, userId: string): Promise<string> {
  const { data } = await supabase.from("reminder_prefs").select("timezone").eq("user_id", userId).maybeSingle();
  return data?.timezone ?? DEFAULT_TIME_ZONE;
}

// Sessions counted today in the user's time zone (KAN-49). Two days of rows covers every time zone.
export async function getToday(supabase: Db, userId: string) {
  const since = new Date(Date.now() - 2 * 24 * 60 * 60 * 1000).toISOString();
  const [timeZone, { data: sessions }] = await Promise.all([
    getTimeZone(supabase, userId),
    supabase.from("sessions").select("id, created_at, status").eq("user_id", userId).gte("created_at", since),
  ]);
  const ids = (sessions ?? []).map((session) => session.id);
  const { data: logs } = ids.length
    ? await supabase.from("exercise_logs").select("session_id, item_key, status").in("session_id", ids)
    : { data: [] };
  return { ...countToday(sessions ?? [], logs ?? [], timeZone, new Date()), timeZone };
}

// Everything the check-in rules need about this user, read through their own access rules.
export async function loadCoachContext(supabase: Db, userId: string) {
  const week = new Date(Date.now() - WEEK_MS).toISOString();
  const settings = await getSafetySettings(supabase);
  const [profile, enforcement, intakeResult, libraryResult, logsResult, otherConditions, prefs] = await Promise.all([
    getProfile(supabase, userId),
    getEnforcement(supabase, userId, settings.defaultPainLimit),
    supabase.from("intakes").select("*").eq("user_id", userId).maybeSingle(),
    // Reviewers can read pending entries too, so approval is always checked here as well.
    supabase.from("exercises").select("*").eq("status", "approved"),
    supabase.from("exercise_logs").select("item_key").eq("user_id", userId).eq("status", "done").like("item_key", "rx:%").gte("logged_at", week),
    otherConditionTexts(supabase, userId),
    getExercisePrefs(supabase, userId),
  ]);

  const doneThisWeek: Record<string, number> = {};
  for (const row of logsResult.data ?? []) {
    doneThisWeek[row.item_key] = (doneThisWeek[row.item_key] ?? 0) + 1;
  }

  const intake = intakeResult.data;
  const rehab = profile.tracks.includes("rehab");
  const expired = planExpired(enforcement);
  const [pacing, today] = await Promise.all([
    intake
      ? getPacing(supabase, userId, { activity: intake.activity_level, daysPerWeek: intake.days_per_week, rehab, planExpired: expired })
      : Promise.resolve({ level: 1, changed: false, reason: "" }),
    getToday(supabase, userId),
  ]);

  return {
    tracks: profile.tracks,
    enforcement,
    library: (libraryResult.data ?? []) as LibraryExercise[],
    doneThisWeek,
    doneToday: today.prescribedDone,
    today: {
      done: today.done,
      target: dailyTarget(enforcement, rehab, profile.sessionsPerDay),
      restDay: isRestDay(profile.exerciseDays, new Date(), today.timeZone),
      belowPrescription: belowPrescription(enforcement, rehab, profile.sessionsPerDay),
    },
    favorites: prefs.favorites,
    hidden: prefs.hidden,
    level: pacing.level,
    pacing,
    planExpired: expired,
    extraUrgentPhrases: settings.extraUrgentPhrases,
    intake: intake
      ? {
          equipment: intake.equipment as string[],
          minutesPerSession: intake.minutes_per_session as number,
          clearanceRequired: needsClearance(intake.concerning, intake.health_history, otherConditions),
          clearanceConfirmed: intake.clearance_confirmed_at !== null,
        }
      : null,
  };
}
