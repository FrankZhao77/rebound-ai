import { describe, expect, it } from "vitest";
import { activeDates, attendanceWeeks } from "@/lib/attendance";

describe("attendance calendar", () => {
  const now = new Date("2026-12-02T20:00:00Z"); // Wednesday, December 2, 2:00 PM in Chicago

  it("lays out whole weeks from Sunday to Saturday, ending with this week", () => {
    const weeks = attendanceWeeks(new Set(), 8, now, "America/Chicago");
    expect(weeks).toHaveLength(8);
    expect(weeks.every((week) => week.length === 7)).toBe(true);
    expect(weeks.at(-1)![0]!.date).toBe("2026-11-29");
    expect(weeks[0]![0]!.date).toBe("2026-10-11");
    expect(new Date(`${weeks[0]![0]!.date}T12:00:00Z`).getUTCDay()).toBe(0);
    const thisWeek = weeks.at(-1)!;
    expect(thisWeek.find((day) => day.isToday)?.date).toBe("2026-12-02");
    expect(thisWeek.filter((day) => day.isFuture).map((day) => day.date)).toEqual(["2026-12-03", "2026-12-04", "2026-12-05"]);
  });

  it("fills a day with a finished session or logged work, in the user's own day", () => {
    const sessions = [
      { id: "a", created_at: "2026-11-30T15:00:00Z", status: "active" },
      { id: "b", created_at: "2026-12-01T03:00:00Z", status: "complete" }, // 9 PM November 30 in Chicago
      { id: "c", created_at: "2026-12-01T16:00:00Z", status: "active" },
    ];
    const logs = [
      { session_id: "a", status: "done" },
      { session_id: "c", status: "skipped" },
    ];
    expect([...activeDates(sessions, logs, "America/Chicago")]).toEqual(["2026-11-30"]);
    const weeks = attendanceWeeks(activeDates(sessions, logs, "America/Chicago"), 8, now, "America/Chicago");
    expect(weeks.at(-1)!.filter((day) => day.active).map((day) => day.date)).toEqual(["2026-11-30"]);
  });
});
