// Progress summaries (KAN-26). They describe what the user logged and never interpret it.
export type ProgressLog = { session_id: string; status: string; pain_score: number | null; logged_at: string };
export type ProgressSession = { id: string; created_at: string };

export type WeekSummary = { start: string; activeDays: number; sessions: number; averagePain: number | null };

const DAY_MS = 24 * 60 * 60 * 1000;

function weekStart(date: Date): Date {
  const day = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));
  const offset = (day.getUTCDay() + 6) % 7;
  return new Date(day.getTime() - offset * DAY_MS);
}

export function summarizeWeeks(sessions: readonly ProgressSession[], logs: readonly ProgressLog[], weeks: number, now: Date): WeekSummary[] {
  const completed = new Set(logs.filter((log) => log.status === "done" || log.status === "modified").map((log) => log.session_id));
  const firstWeek = weekStart(new Date(now.getTime() - (weeks - 1) * 7 * DAY_MS));
  return Array.from({ length: weeks }, (_, index) => {
    const start = new Date(firstWeek.getTime() + index * 7 * DAY_MS);
    const end = start.getTime() + 7 * DAY_MS;
    const inWeek = (iso: string) => {
      const time = new Date(iso).getTime();
      return time >= start.getTime() && time < end;
    };
    const weekSessions = sessions.filter((session) => completed.has(session.id) && inWeek(session.created_at));
    const pains = logs.filter((log) => log.pain_score !== null && inWeek(log.logged_at)).map((log) => log.pain_score as number);
    return {
      start: start.toISOString().slice(0, 10),
      activeDays: new Set(weekSessions.map((session) => session.created_at.slice(0, 10))).size,
      sessions: weekSessions.length,
      averagePain: pains.length > 0 ? Math.round((pains.reduce((sum, pain) => sum + pain, 0) / pains.length) * 10) / 10 : null,
    };
  });
}

function average(values: number[]): number | null {
  return values.length > 0 ? Math.round((values.reduce((sum, value) => sum + value, 0) / values.length) * 10) / 10 : null;
}

// One plain sentence comparing the last two weeks with the two before. No judgment, no diagnosis.
export function describePainTrend(weeks: readonly WeekSummary[]): string {
  const recent = average(weeks.slice(-2).flatMap((week) => (week.averagePain === null ? [] : [week.averagePain])));
  const before = average(weeks.slice(-4, -2).flatMap((week) => (week.averagePain === null ? [] : [week.averagePain])));
  if (recent === null) return "You haven't logged any pain scores in the last two weeks.";
  if (before === null) return `Your average logged pain over the last two weeks was ${recent} out of 10.`;
  const direction = recent < before ? "lower than" : recent > before ? "higher than" : "the same as";
  return `Your average logged pain over the last two weeks was ${recent} out of 10, ${direction} the ${before} you logged in the two weeks before.`;
}
