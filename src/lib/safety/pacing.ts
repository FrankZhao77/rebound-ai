// Pacing rules for progression (KAN-17, KAN-18, KAN-23). They're plain code so the AI
// can't change them, and the reviewer page lists them for sign-off.
export const PACING_RULES = {
  maxLevel: 3,
  // A level can rise by one at most, and no sooner than this many days after the last change.
  minDaysBetweenIncreases: 7,
  // Completed sessions needed in the last 7 days, and never fewer than the user's own weekly plan.
  minCompletedSessions: 2,
  // Logged pain above this in the last 7 days holds progression.
  maxPainForProgress: 3,
  // Average effort above this (1 to 10) holds progression.
  maxEffortForProgress: 7,
} as const;

export const PACING_RULE_TEXT = [
  "A level rises by one at most, and no sooner than 7 days after the last change.",
  "Rising needs at least 2 completed sessions in the last 7 days, and at least as many as the user's weekly plan.",
  "Any logged pain above 3 in the last 7 days, or a pain or urgent flag, blocks a rise.",
  "Average effort above 7 out of 10 blocks a rise.",
  "High soreness holds the level. High soreness at two check-ins in a row, or a pain flag, lowers it by one.",
  "Rehab users don't progress. Their clinician's plan sets the pace.",
  "Once a clinician plan's end date passes, progression stops until the user checks with their clinician.",
];

export type ActivityLevel = "low" | "some" | "active";

export function startingLevel(activity: ActivityLevel): number {
  return activity === "active" ? 2 : 1;
}

export type PacingHistory = {
  completedLast7Days: number;
  maxPainLast7Days: number | null;
  averageEffortLast7Days: number | null;
  flagsLast7Days: number;
  // Newest first. A null means the check-in didn't report soreness.
  recentSoreness: (string | null)[];
};

export type PacingInput = {
  current: { level: number; changedAt: Date } | null;
  activity: ActivityLevel;
  daysPerWeek: number;
  rehab: boolean;
  planExpired: boolean;
  history: PacingHistory;
  now: Date;
};

export type PacingResult = { level: number; changed: boolean; reason: string };

const DAY_MS = 24 * 60 * 60 * 1000;

export function evaluatePacing(input: PacingInput): PacingResult {
  const { history, now } = input;
  const start = input.current ?? { level: startingLevel(input.activity), changedAt: now };
  const level = start.level;
  const hold = (reason: string): PacingResult => ({ level, changed: input.current === null, reason });

  if (input.rehab) return hold("Your clinician's plan sets your pace, so the app doesn't progress you.");
  if (input.planExpired) return hold("Your plan's end date has passed. Check with your clinician before you progress.");

  const [latest, previous] = history.recentSoreness;
  if (level > 1 && (history.flagsLast7Days > 0 || (latest === "high" && previous === "high"))) {
    return {
      level: level - 1,
      changed: true,
      reason: history.flagsLast7Days > 0
        ? "Eased back a level because of a recent pain or safety flag."
        : "Eased back a level because you reported high soreness twice in a row.",
    };
  }
  if (latest === "high") return hold("Holding your level because you reported high soreness.");
  if (input.current === null) return { level, changed: true, reason: "Starting from the activity level you gave in your details." };
  if (level >= PACING_RULES.maxLevel) return hold("You're at the highest level.");

  const daysSinceChange = (now.getTime() - start.changedAt.getTime()) / DAY_MS;
  if (daysSinceChange < PACING_RULES.minDaysBetweenIncreases) {
    return hold("Holding your level. A level can rise at most once a week.");
  }
  const needed = Math.max(PACING_RULES.minCompletedSessions, input.daysPerWeek);
  if (history.completedLast7Days < needed) {
    return hold(`Holding your level until you complete ${needed} sessions in a week. You've done ${history.completedLast7Days} in the last 7 days.`);
  }
  if (history.flagsLast7Days > 0 || (history.maxPainLast7Days ?? 0) > PACING_RULES.maxPainForProgress) {
    return hold("Holding your level because of recent pain.");
  }
  if ((history.averageEffortLast7Days ?? 0) > PACING_RULES.maxEffortForProgress) {
    return hold("Holding your level because recent sessions felt hard.");
  }
  return {
    level: level + 1,
    changed: true,
    reason: `Moved up to level ${level + 1} because you completed ${history.completedLast7Days} sessions this week with low pain.`,
  };
}
