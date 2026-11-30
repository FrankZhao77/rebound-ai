import type { Enforcement } from "@/lib/plan/enforcement";

// Today's session count (KAN-49). "Today" is the user's own calendar day.
export const DEFAULT_TIME_ZONE = "America/Chicago";

export function localDate(when: Date, timeZone: string): string {
  try {
    return new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" }).format(when);
  } catch {
    return new Intl.DateTimeFormat("en-CA", { timeZone: DEFAULT_TIME_ZONE, year: "numeric", month: "2-digit", day: "2-digit" }).format(when);
  }
}

// Rehab follows the plan's busiest daily exercise. Everyone else aims for one session a day.
export function dailyTarget(enforcement: Enforcement, rehab: boolean): number {
  if (!rehab) return 1;
  const perDay = enforcement.prescribed.map((rx) => rx.perDay ?? 1);
  return perDay.length > 0 ? Math.max(...perDay) : 1;
}

export type DaySession = { id: string; created_at: string; status: string };
export type DayLog = { session_id: string; item_key: string; status: string };

// A session counts once it's finished or has an exercise logged as done or modified.
export function countToday(sessions: readonly DaySession[], logs: readonly DayLog[], timeZone: string, now: Date) {
  const today = localDate(now, timeZone);
  const todays = sessions.filter((session) => localDate(new Date(session.created_at), timeZone) === today);
  const active = new Set(logs.filter((log) => log.status === "done" || log.status === "modified").map((log) => log.session_id));
  const counted = todays.filter((session) => session.status === "complete" || active.has(session.id));
  const countedIds = new Set(counted.map((session) => session.id));

  const prescribedDone: Record<string, number> = {};
  for (const log of logs) {
    if (log.status === "done" && log.item_key.startsWith("rx:") && countedIds.has(log.session_id)) {
      prescribedDone[log.item_key] = (prescribedDone[log.item_key] ?? 0) + 1;
    }
  }
  return { done: counted.length, prescribedDone };
}

export function counterText(done: number, target: number): { headline: string; detail: string } {
  if (done >= target) {
    return {
      headline: target === 1 ? "You've done today's session." : `You've done all ${target} of today's sessions.`,
      detail: "Nice work. Rest is part of the plan too.",
    };
  }
  return {
    headline: target === 1 ? "Today's session" : `Session ${done + 1} of ${target} today`,
    detail: done === 0 ? "You haven't done a session yet today." : `You've done ${done} so far.`,
  };
}
