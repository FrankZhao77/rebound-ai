import { describe, expect, it } from "vitest";
import { isDue, REMINDER_BODY, REMINDER_TITLE } from "@/lib/reminders";

describe("reminders (KAN-27)", () => {
  const pref = { days: [1, 3, 5], time_of_day: "18:00", timezone: "America/Chicago", last_sent_on: null };

  it("fires in the user's own time zone", () => {
    // 18:05 in Chicago on Monday, November 16 2026 is 00:05 UTC on Tuesday.
    expect(isDue(pref, new Date("2026-11-17T00:05:00Z"))).toEqual({ due: true, localDate: "2026-11-16" });
    expect(isDue({ ...pref, timezone: "Asia/Tokyo" }, new Date("2026-11-17T00:05:00Z")).due).toBe(false);
  });

  it("skips other days, other times and a second send the same day", () => {
    expect(isDue(pref, new Date("2026-11-18T00:05:00Z")).due).toBe(false);
    expect(isDue(pref, new Date("2026-11-16T23:30:00Z")).due).toBe(false);
    expect(isDue({ ...pref, last_sent_on: "2026-11-16" }, new Date("2026-11-17T00:05:00Z")).due).toBe(false);
  });

  it("ignores a broken time zone", () => {
    expect(isDue({ ...pref, timezone: "Not/AZone" }, new Date()).due).toBe(false);
  });

  it("keeps health details off the lock screen", () => {
    expect(`${REMINDER_TITLE} ${REMINDER_BODY}`).not.toMatch(/pain|rehab|injur|knee|weight|plan|session/i);
  });
});
