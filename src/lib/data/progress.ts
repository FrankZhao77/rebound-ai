import { activeDates, attendanceWeeks } from "@/lib/attendance";
import { describePainTrend, summarizeWeeks } from "@/lib/progress";
import { getTimeZone, type Db } from "./context";

export const PROGRESS_WEEKS = 8;

export async function loadProgress(supabase: Db, userId: string) {
  // One extra week, so the calendar's first Sunday is always covered.
  const since = new Date(Date.now() - (PROGRESS_WEEKS + 1) * 7 * 24 * 60 * 60 * 1000).toISOString();
  const [sessions, logs, intake, weights, flags, timeZone] = await Promise.all([
    supabase.from("sessions").select("id, created_at, status").eq("user_id", userId).gte("created_at", since),
    supabase.from("exercise_logs").select("session_id, status, pain_score, logged_at").eq("user_id", userId).gte("logged_at", since),
    supabase.from("intakes").select("days_per_week, goals, goal_weight_lbs").eq("user_id", userId).maybeSingle(),
    supabase.from("weight_logs").select("id, weight_lbs, logged_on").eq("user_id", userId).order("logged_on", { ascending: false }).limit(20),
    supabase.from("safety_events").select("kind").eq("user_id", userId).gte("created_at", since),
    getTimeZone(supabase, userId),
  ]);
  const now = new Date();
  const weeks = summarizeWeeks(sessions.data ?? [], logs.data ?? [], PROGRESS_WEEKS, now);
  const completedSessions = weeks.reduce((sum, week) => sum + week.sessions, 0);
  const calendar = attendanceWeeks(activeDates(sessions.data ?? [], logs.data ?? [], timeZone), PROGRESS_WEEKS, now, timeZone);
  return {
    weeks,
    calendar,
    daysThisWeek: calendar.at(-1)!.filter((day) => day.active).length,
    completedSessions,
    painTrend: describePainTrend(weeks),
    daysPerWeek: intake.data?.days_per_week ?? 3,
    goals: intake.data?.goals ?? "",
    goalWeight: intake.data?.goal_weight_lbs as number | null | undefined,
    weights: (weights.data ?? []) as { id: string; weight_lbs: number; logged_on: string }[],
    flagCount: (flags.data ?? []).filter((flag) => flag.kind === "pain_limit" || flag.kind === "urgent").length,
  };
}
