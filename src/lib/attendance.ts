import { localDate } from "@/lib/coach/daily";

// The attendance calendar on the Progress tab: one row per week, Sunday to Saturday, in the
// user's own time zone. A day is filled when it has a session that was finished or had work logged.
export type AttendanceDay = { date: string; active: boolean; isToday: boolean; isFuture: boolean };

const DAY_MS = 24 * 60 * 60 * 1000;

function addDays(date: string, days: number): string {
  return new Date(Date.parse(`${date}T12:00:00Z`) + days * DAY_MS).toISOString().slice(0, 10);
}

export function activeDates(
  sessions: readonly { id: string; created_at: string; status: string }[],
  logs: readonly { session_id: string; status: string }[],
  timeZone: string,
): Set<string> {
  const worked = new Set(logs.filter((log) => log.status === "done" || log.status === "modified").map((log) => log.session_id));
  return new Set(
    sessions
      .filter((session) => session.status === "complete" || worked.has(session.id))
      .map((session) => localDate(new Date(session.created_at), timeZone)),
  );
}

export function attendanceWeeks(active: ReadonlySet<string>, weeks: number, now: Date, timeZone: string): AttendanceDay[][] {
  const today = localDate(now, timeZone);
  const weekday = new Date(`${today}T12:00:00Z`).getUTCDay();
  const firstSunday = addDays(today, -weekday - 7 * (weeks - 1));
  return Array.from({ length: weeks }, (_, week) =>
    Array.from({ length: 7 }, (_, day) => {
      const date = addDays(firstSunday, week * 7 + day);
      return { date, active: active.has(date), isToday: date === today, isFuture: date > today };
    }),
  );
}
