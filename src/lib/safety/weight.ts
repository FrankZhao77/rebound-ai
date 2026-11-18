// Weight goal checks (KAN-18). The app refuses fast loss and offers a realistic pace instead.
export const MAX_SAFE_LOSS_LBS_PER_WEEK = 2;

export type GoalCheck = { ok: true } | { ok: false; message: string };

function realisticWeeks(lbs: number): number {
  return Math.ceil(lbs / MAX_SAFE_LOSS_LBS_PER_WEEK);
}

function refusal(lbs: number, weeks: number): GoalCheck {
  return {
    ok: false,
    message: `Losing ${lbs} pounds in ${weeks} week${weeks === 1 ? "" : "s"} is faster than is safe. A realistic pace is up to ${MAX_SAFE_LOSS_LBS_PER_WEEK} pounds a week, so plan on at least ${realisticWeeks(lbs)} weeks.`,
  };
}

export function checkWeightGoal(currentLbs: number | null, goalLbs: number | null, weeks: number | null): GoalCheck {
  if (currentLbs === null || goalLbs === null || weeks === null) return { ok: true };
  const loss = currentLbs - goalLbs;
  if (loss <= 0) return { ok: true };
  if (goalLbs < currentLbs * 0.6) {
    return { ok: false, message: "That goal would mean losing more than 40% of your weight. Please set a goal with a clinician." };
  }
  return loss / weeks > MAX_SAFE_LOSS_LBS_PER_WEEK ? refusal(loss, weeks) : { ok: true };
}

const UNIT_WEEKS: Record<string, number> = { day: 1 / 7, days: 1 / 7, week: 1, weeks: 1, month: 4.3, months: 4.3 };

// Catches goals written as text, such as "lose 30 pounds in a month".
export function checkGoalText(goals: string): GoalCheck {
  const match = goals.match(/\blose\s+(\d{1,3})\s*(?:lbs?|pounds?)\b.{0,15}?\b(?:in|within|by)\s+(?:a|an|one|(\d{1,3}))\s*(days?|weeks?|months?)\b/i);
  if (!match) return { ok: true };
  const lbs = Number(match[1]);
  const weeks = Math.max((match[2] ? Number(match[2]) : 1) * (UNIT_WEEKS[match[3]!.toLowerCase()] ?? 1), 1 / 7);
  return lbs / weeks > MAX_SAFE_LOSS_LBS_PER_WEEK ? refusal(lbs, Math.max(1, Math.round(weeks))) : { ok: true };
}
