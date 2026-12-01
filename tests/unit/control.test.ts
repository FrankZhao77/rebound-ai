import { describe, expect, it, vi } from "vitest";
import { EXERCISES } from "../../content/exercises";
import { ROUTINES } from "../../content/routines";
import { NO_QUICK_INPUTS, runCheckin, type CheckinInput } from "@/lib/coach/checkin";
import { belowPrescription, counterText, dailyChoices, dailyTarget, isRestDay } from "@/lib/coach/daily";
import { eligibleExercises, ineligibleReason } from "@/lib/coach/session";
import type { AiSelection, LibraryExercise } from "@/lib/coach/types";
import { buildEnforcement, NO_PLAN_ENFORCEMENT } from "@/lib/plan/enforcement";
import type { PlanItem } from "@/lib/plan/types";

const library: LibraryExercise[] = EXERCISES.map((exercise) => ({ ...exercise, version: 1 }));
const allEquipment = ["chair", "wall", "mat", "bands", "weights"];
const threeDaily = buildEnforcement([
  { id: "1", kind: "prescribed_exercise", text: "Finger flexion", source_quote: "", unclear: false, blocked_tags: [], per_week: 21, per_day: 3, pain_limit: null, dose: null, date: null } satisfies PlanItem,
]);

function input(overrides: Partial<CheckinInput> = {}): CheckinInput {
  return {
    text: "Feeling good", quick: { ...NO_QUICK_INPUTS, minutes: 15, pain: 0 }, followupAsked: true, mode: { kind: "coach" },
    tracks: ["prehab"], intake: { equipment: allEquipment, minutesPerSession: 15, clearanceRequired: false, clearanceConfirmed: false },
    enforcement: NO_PLAN_ENFORCEMENT, library, doneThisWeek: {}, level: 3, extraUrgentPhrases: [], ...overrides,
  };
}
const pick = (ids: string[]): AiSelection => ({ minutes_available: null, pain_score: null, focus_area: "full body", urgent_concern: false, out_of_scope: false, exercise_ids: ids });

describe("daily target and schedule (KAN-50)", () => {
  it("lets non-rehab users choose 1 to 3 a day, defaulting to 1", () => {
    expect(dailyChoices(NO_PLAN_ENFORCEMENT, false)).toEqual([1, 2, 3]);
    expect(dailyTarget(NO_PLAN_ENFORCEMENT, false)).toBe(1);
    expect(dailyTarget(NO_PLAN_ENFORCEMENT, false, 2)).toBe(2);
    expect(dailyTarget(NO_PLAN_ENFORCEMENT, false, 9)).toBe(3);
  });

  it("lets rehab users go below the clinician's count but never above it", () => {
    expect(dailyChoices(threeDaily, true)).toEqual([1, 2, 3]);
    expect(dailyTarget(threeDaily, true)).toBe(3);
    expect(dailyTarget(threeDaily, true, 2)).toBe(2);
    expect(dailyTarget(threeDaily, true, 5)).toBe(3);
    expect(belowPrescription(threeDaily, true, 2)).toBe(true);
    expect(belowPrescription(threeDaily, true, 3)).toBe(false);
    expect(belowPrescription(threeDaily, true, null)).toBe(false);
  });

  it("marks days outside the schedule as rest days, in the user's time zone", () => {
    const sundayEveningChicago = new Date("2026-11-30T03:00:00Z"); // Sunday 9 PM in Chicago, Monday in UTC
    expect(isRestDay([1, 3, 5], sundayEveningChicago, "America/Chicago")).toBe(true);
    expect(isRestDay([0], sundayEveningChicago, "America/Chicago")).toBe(false);
    expect(isRestDay(null, sundayEveningChicago, "America/Chicago")).toBe(false);
    expect(counterText(0, 1, true).headline).toBe("Rest day");
    expect(counterText(1, 2, true).headline).toBe("Session 2 of 2 today");
  });
});

describe("favorite and hidden exercises (KAN-51)", () => {
  const rules = { blockedTags: [], blockAllAdditions: false, equipment: allEquipment, rehab: false, maxLevel: 3, gentleOnly: false };

  it("never offers a hidden exercise", () => {
    const hidden = new Set(["march-in-place", "cat-cow"]);
    const eligible = eligibleExercises(library, { ...rules, hidden });
    expect(eligible.some((exercise) => hidden.has(exercise.id))).toBe(false);
    expect(eligible.length).toBe(eligibleExercises(library, rules).length - 2);
  });

  it("keeps hidden exercises out even when the AI picks them", async () => {
    const outcome = await runCheckin(input({ hidden: new Set(["cat-cow"]) }), async () => pick(["cat-cow", "march-in-place"]));
    if (outcome.kind !== "session") throw new Error(outcome.kind);
    expect(outcome.items.map((item) => item.key)).not.toContain("lib:cat-cow");
  });

  it("keeps hidden exercises out of fallback routines", async () => {
    const routine = ROUTINES[0]!;
    const hidden = new Set<string>(routine.exerciseIds);
    const select = vi.fn();
    const outcome = await runCheckin(input({ hidden, mode: { kind: "routine", source: "fallback", name: routine.name, exerciseIds: routine.exerciseIds } }), select);
    expect(outcome.kind === "session" ? outcome.items.filter((item) => item.source === "library" && hidden.has(item.exerciseId)) : []).toEqual([]);
  });

  it("says so when hiding leaves nothing that fits", async () => {
    const hidden = new Set(library.map((exercise) => exercise.id));
    const select = vi.fn();
    expect(await runCheckin(input({ hidden }), select)).toEqual({ kind: "all_hidden" });
    expect(select).not.toHaveBeenCalled();
  });

  it("tops up with favorites that fit and passes them to the AI", async () => {
    const select = vi.fn(async () => pick(["march-in-place"]));
    const favorites = new Set(["seated-trunk-rotation"]);
    const outcome = await runCheckin(input({ favorites }), select);
    expect(select).toHaveBeenCalledWith(expect.objectContaining({ favorites }));
    if (outcome.kind !== "session") throw new Error(outcome.kind);
    expect(outcome.items.map((item) => item.key)).toContain("lib:seated-trunk-rotation");
  });

  it("never favorites its way past a restriction, and says why it was left out", async () => {
    const enforcement = buildEnforcement([
      { id: "r", kind: "restriction", text: "No kneeling", source_quote: "", unclear: false, blocked_tags: ["kneeling"], per_week: null, per_day: null, pain_limit: null, dose: null, date: null },
    ]);
    const outcome = await runCheckin(input({ enforcement, favorites: new Set(["cat-cow"]) }), async () => pick(["cat-cow", "march-in-place"]));
    if (outcome.kind !== "session") throw new Error(outcome.kind);
    expect(outcome.items.map((item) => item.key)).not.toContain("lib:cat-cow");
    expect(outcome.reason).toContain("Cat-cow (your restrictions rule it out)");
  });

  it("explains why an exercise isn't available", () => {
    const byId = (id: string) => library.find((exercise) => exercise.id === id)!;
    expect(ineligibleReason(byId("seated-dumbbell-press"), { ...rules, equipment: [] })).toBe("it needs equipment you don't have");
    expect(ineligibleReason(byId("seated-dumbbell-press"), { ...rules, maxLevel: 1 })).toBe("it's above today's level");
    expect(ineligibleReason(byId("march-in-place"), rules)).toBeNull();
  });
});

describe("own routines (KAN-52)", () => {
  const routine = (ids: string[]) => ({ kind: "routine" as const, source: "routine" as const, name: "Morning stretch", exerciseIds: ids });

  it("runs in the saved order without the AI", async () => {
    const select = vi.fn();
    const outcome = await runCheckin(input({ mode: routine(["seated-trunk-rotation", "march-in-place", "cat-cow"]) }), select);
    expect(select).not.toHaveBeenCalled();
    if (outcome.kind !== "session") throw new Error(outcome.kind);
    expect(outcome.source).toBe("routine");
    expect(outcome.items.map((item) => item.key)).toEqual(["lib:seated-trunk-rotation", "lib:march-in-place", "lib:cat-cow"]);
    expect(outcome.reason).toContain('Your routine "Morning stretch"');
  });

  it("leaves out what fails today's rules, with the reason", async () => {
    const enforcement = buildEnforcement([
      { id: "r", kind: "restriction", text: "No kneeling", source_quote: "", unclear: false, blocked_tags: ["kneeling"], per_week: null, per_day: null, pain_limit: null, dose: null, date: null },
    ]);
    const outcome = await runCheckin(input({ enforcement, hidden: new Set(["march-in-place"]), mode: routine(["cat-cow", "march-in-place", "seated-trunk-rotation"]) }), vi.fn());
    if (outcome.kind !== "session") throw new Error(outcome.kind);
    expect(outcome.items.map((item) => item.key)).toEqual(["lib:seated-trunk-rotation"]);
    expect(outcome.reason).toContain("Cat-cow (your restrictions rule it out)");
    expect(outcome.reason).toContain("March in place (you hid it)");
  });

  it("shows no session when nothing in the routine passes", async () => {
    const outcome = await runCheckin(input({ level: 1, mode: routine(["seated-dumbbell-press"]) }), vi.fn());
    expect(outcome.kind).toBe("no_compliant_session");
  });

  it("still screens the check-in before any routine", async () => {
    const outcome = await runCheckin(input({ text: "crushing chest pain", mode: routine(["march-in-place"]) }), vi.fn());
    expect(outcome.kind).toBe("urgent");
  });

  it("keeps the library dose", async () => {
    const outcome = await runCheckin(input({ mode: routine(["march-in-place"]) }), vi.fn());
    if (outcome.kind !== "session") throw new Error(outcome.kind);
    const item = outcome.items[0]!;
    expect(item.source === "library" && item.dose).toBe(library.find((exercise) => exercise.id === "march-in-place")!.dose);
  });
});
