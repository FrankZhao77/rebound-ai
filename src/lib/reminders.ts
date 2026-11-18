// Reminder timing (KAN-27). The job runs every 15 minutes, and each reminder fires once per local day.
export const WINDOW_MINUTES = 15;

export type ReminderPref = { days: number[]; time_of_day: string; timezone: string; last_sent_on: string | null };

export function localNow(now: Date, timezone: string): { date: string; day: number; minutes: number } {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat("en-US", { timeZone: timezone, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", weekday: "short", hourCycle: "h23" })
      .formatToParts(now)
      .map((part) => [part.type, part.value]),
  );
  const day = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].indexOf(parts.weekday!);
  return { date: `${parts.year}-${parts.month}-${parts.day}`, day, minutes: Number(parts.hour) * 60 + Number(parts.minute) };
}

export function isDue(pref: ReminderPref, now: Date): { due: boolean; localDate: string } {
  let local;
  try {
    local = localNow(now, pref.timezone);
  } catch {
    return { due: false, localDate: "" };
  }
  const [hours, minutes] = pref.time_of_day.split(":").map(Number);
  const target = hours! * 60 + minutes!;
  const due = pref.days.includes(local.day) && local.minutes >= target && local.minutes < target + WINDOW_MINUTES && pref.last_sent_on !== local.date;
  return { due, localDate: local.date };
}

// Lock screens show this, so it never mentions health, pain or the plan.
export const REMINDER_TITLE = "Rebound";
export const REMINDER_BODY = "Time for your check-in.";
