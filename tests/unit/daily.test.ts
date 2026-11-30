import { describe, expect, it } from "vitest";
import { countToday, counterText, dailyTarget } from "@/lib/coach/daily";
import { buildEnforcement, NO_PLAN_ENFORCEMENT } from "@/lib/plan/enforcement";
import type { PlanItem } from "@/lib/plan/types";

const rx = (overrides: Partial<PlanItem>): PlanItem => ({
  id: "1", kind: "prescribed_exercise", text: "Finger flexion", source_quote: "", unclear: false, blocked_tags: [],
  per_week: null, per_day: null, pain_limit: null, dose: null, date: null, ...overrides,
});

describe("daily targets (KAN-49)", () => {
  it("reads times a day from the plan", () => {
    const enforcement = buildEnforcement([rx({ per_day: 3, per_week: 21 })]);
    expect(enforcement.prescribed[0]).toMatchObject({ perDay: 3, perWeek: 21 });
    expect(dailyTarget(enforcement, true)).toBe(3);
  });

  it("reads older plans that stored 3 times daily as 21 a week", () => {
    expect(buildEnforcement([rx({ per_week: 21 })]).prescribed[0]?.perDay).toBe(3);
    expect(buildEnforcement([rx({ per_week: 3 })]).prescribed[0]?.perDay).toBeNull();
  });

  it("aims for one session a day without a daily plan", () => {
    expect(dailyTarget(NO_PLAN_ENFORCEMENT, false)).toBe(1);
    expect(dailyTarget(buildEnforcement([rx({ per_week: 3 })]), true)).toBe(1);
  });
});

describe("today's count", () => {
  const now = new Date("2026-11-30T20:00:00Z"); // 2:00 PM in Chicago
  const sessions = [
    { id: "a", created_at: "2026-11-30T14:00:00Z", status: "complete" },
    { id: "b", created_at: "2026-11-30T18:00:00Z", status: "active" },
    { id: "c", created_at: "2026-11-30T19:00:00Z", status: "active" },
    { id: "d", created_at: "2026-11-30T05:00:00Z", status: "complete" }, // 11 PM the day before in Chicago
  ];
  const logs = [
    { session_id: "a", item_key: "rx:1", status: "done" },
    { session_id: "b", item_key: "rx:1", status: "done" },
    { session_id: "c", item_key: "lib:x", status: "skipped" },
  ];

  it("counts finished sessions and ones with work logged, in the user's own day", () => {
    const result = countToday(sessions, logs, "America/Chicago", now);
    expect(result.done).toBe(2);
    expect(result.prescribedDone).toEqual({ "rx:1": 2 });
  });

  it("uses the user's time zone for the day boundary", () => {
    // It is already December 1 in Tokyo, where only session b falls on that day.
    expect(countToday(sessions, logs, "Asia/Tokyo", now).done).toBe(1);
  });

  it("describes progress without pressure", () => {
    expect(counterText(1, 3).headline).toBe("Session 2 of 3 today");
    expect(counterText(0, 1).headline).toBe("Today's session");
    expect(counterText(3, 3).headline).toBe("You've done all 3 of today's sessions.");
    expect(`${counterText(0, 3).detail} ${counterText(3, 3).detail}`).not.toMatch(/miss|behind|fail|should/i);
  });
});
