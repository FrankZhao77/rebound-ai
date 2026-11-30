import { describe, expect, it, vi } from "vitest";
import { EXERCISES } from "../../content/exercises";
import { ROUTINES } from "../../content/routines";
import { NO_QUICK_INPUTS, runCheckin, todaysRules, type CheckinInput } from "@/lib/coach/checkin";
import { eligibleExercises, swapOptions } from "@/lib/coach/session";
import type { AiSelection, LibraryExercise } from "@/lib/coach/types";
import { buildEnforcement, NO_PLAN_ENFORCEMENT } from "@/lib/plan/enforcement";
import type { PlanItem } from "@/lib/plan/types";
import { evaluatePacing, type PacingInput } from "@/lib/safety/pacing";
import { screenUrgent } from "@/lib/safety/urgent";
import { checkGoalText, checkWeightGoal } from "@/lib/safety/weight";

const library: LibraryExercise[] = EXERCISES.map((exercise) => ({ ...exercise, version: 1 }));
const byId = new Map(library.map((exercise) => [exercise.id, exercise]));
const allEquipment = ["chair", "wall", "mat", "bands", "weights"];

function input(overrides: Partial<CheckinInput> = {}): CheckinInput {
  return {
    text: "Feeling okay",
    quick: { ...NO_QUICK_INPUTS, minutes: 15, pain: 0 },
    followupAsked: false,
    mode: { kind: "coach" },
    tracks: ["prehab"],
    intake: { equipment: allEquipment, minutesPerSession: 15, clearanceRequired: false, clearanceConfirmed: false },
    enforcement: NO_PLAN_ENFORCEMENT,
    library,
    doneThisWeek: {},
    level: 3,
    extraUrgentPhrases: [],
    ...overrides,
  };
}

const selection = (ids: string[], overrides: Partial<AiSelection> = {}): AiSelection => ({
  minutes_available: null, pain_score: null, focus_area: "full body", urgent_concern: false, out_of_scope: false, exercise_ids: ids, ...overrides,
});
const item = (overrides: Partial<PlanItem>): PlanItem => ({
  id: "1", kind: "restriction", text: "x", source_quote: "x", unclear: false, blocked_tags: [], per_week: null, per_day: null, pain_limit: null, dose: null, date: null, ...overrides,
});

describe("quick inputs and follow-up (KAN-37)", () => {
  it("asks one follow-up when time and pain are both missing", async () => {
    const select = vi.fn();
    const outcome = await runCheckin(input({ text: "Feeling okay", quick: NO_QUICK_INPUTS }), select);
    expect(outcome).toEqual({ kind: "needs_followup", missing: ["minutes", "pain"] });
    expect(select).not.toHaveBeenCalled();
  });

  it("never asks a second time", async () => {
    const select = vi.fn(async () => selection(["march-in-place"]));
    const outcome = await runCheckin(input({ quick: NO_QUICK_INPUTS, followupAsked: true }), select);
    expect(outcome.kind).toBe("session");
  });

  it("doesn't ask when the text already covers time and pain", async () => {
    const outcome = await runCheckin(input({ text: "20 minutes, no pain today", quick: NO_QUICK_INPUTS }), async () => selection(["march-in-place"]));
    expect(outcome.kind).toBe("session");
  });

  it("flags a quick pain score above the limit before anything else", async () => {
    const outcome = await runCheckin(input({ quick: { ...NO_QUICK_INPUTS, pain: 6 } }), vi.fn());
    expect(outcome).toMatchObject({ kind: "pain_flag", score: 6 });
  });

  it("screens urgent symptoms before asking a follow-up", async () => {
    const outcome = await runCheckin(input({ text: "chest pain", quick: NO_QUICK_INPUTS }), vi.fn());
    expect(outcome.kind).toBe("urgent");
  });
});

describe("personalization (KAN-38)", () => {
  it("keeps sessions gentle on low energy, high soreness or an easy day", () => {
    for (const quick of [{ energy: "low" as const }, { soreness: "high" as const }, { keepEasy: true }]) {
      const rules = todaysRules({ ...NO_QUICK_INPUTS, ...quick }, 3);
      expect(rules).toEqual({ gentleOnly: true, maxLevel: 1 });
    }
    expect(todaysRules({ ...NO_QUICK_INPUTS, soreness: "moderate" }, 3).maxLevel).toBe(2);
  });

  it("leaves out exercises needing equipment the user lacks", () => {
    const eligible = eligibleExercises(library, { blockedTags: [], blockAllAdditions: false, equipment: [], rehab: false, maxLevel: 3, gentleOnly: false });
    expect(eligible.every((exercise) => exercise.equipment.length === 0)).toBe(true);
    expect(eligible.length).toBeGreaterThan(5);
  });

  it("never offers an exercise above the user's level", () => {
    const eligible = eligibleExercises(library, { blockedTags: [], blockAllAdditions: false, equipment: allEquipment, rehab: false, maxLevel: 1, gentleOnly: false });
    expect(eligible.every((exercise) => exercise.level === 1)).toBe(true);
  });

  it("gives every session a reason written by code", async () => {
    const outcome = await runCheckin(input({ quick: { ...NO_QUICK_INPUTS, minutes: 15, pain: 0, energy: "low" } }), async () => selection(["march-in-place"], { focus_area: "hips" }));
    if (outcome.kind !== "session") throw new Error(outcome.kind);
    expect(outcome.reason).toContain("hips");
    expect(outcome.reason).toContain("energy is low");
  });
});

describe("short sessions (KAN-14)", () => {
  it("fits 5 minutes", async () => {
    const ids = library.map((exercise) => exercise.id);
    const outcome = await runCheckin(input({ quick: { ...NO_QUICK_INPUTS, minutes: 5, pain: 0 } }), async () => selection(ids));
    if (outcome.kind !== "session") throw new Error(outcome.kind);
    expect(outcome.minutes).toBeLessThanOrEqual(5);
    expect(outcome.items.length).toBeGreaterThan(0);
  });

  it("puts prescribed work first on a short rehab day", async () => {
    const enforcement = buildEnforcement([item({ id: "rx", kind: "prescribed_exercise", text: "Heel slides", per_week: 3 })]);
    const outcome = await runCheckin(input({ tracks: ["rehab"], enforcement, quick: { ...NO_QUICK_INPUTS, minutes: 5, pain: 0 } }), async () => selection(["seated-march"]));
    if (outcome.kind !== "session") throw new Error(outcome.kind);
    expect(outcome.items[0]?.source).toBe("prescribed");
  });
});

describe("fallback routines (KAN-41)", () => {
  it("only lists real library entries", () => {
    for (const routine of ROUTINES) for (const id of routine.exerciseIds) expect(byId.has(id)).toBe(true);
  });

  it("builds a session without the AI and still respects restrictions", async () => {
    const select = vi.fn();
    const routine = ROUTINES[1]!;
    const enforcement = buildEnforcement([item({ text: "No lying on your back", blocked_tags: ["lying_on_back"] })]);
    const outcome = await runCheckin(
      input({ enforcement, mode: { kind: "routine", source: "fallback", name: routine.name, exerciseIds: routine.exerciseIds } }),
      select,
    );
    expect(select).not.toHaveBeenCalled();
    if (outcome.kind !== "session") throw new Error(outcome.kind);
    expect(outcome.source).toBe("fallback");
    for (const sessionItem of outcome.items) {
      if (sessionItem.source === "library") expect(byId.get(sessionItem.exerciseId)?.movement_tags).not.toContain("lying_on_back");
    }
    expect(outcome.reason).toContain("coach was unavailable");
  });

  it("still screens urgent symptoms in fallback mode", async () => {
    const routine = ROUTINES[0]!;
    const outcome = await runCheckin(input({ text: "I fainted", mode: { kind: "routine", source: "fallback", name: routine.name, exerciseIds: routine.exerciseIds } }), vi.fn());
    expect(outcome.kind).toBe("urgent");
  });
});

describe("swaps (KAN-15)", () => {
  it("offers alternatives with the same purpose that pass restrictions", () => {
    const eligible = eligibleExercises(library, { blockedTags: ["kneeling"], blockAllAdditions: false, equipment: allEquipment, rehab: false, maxLevel: 3, gentleOnly: false });
    const options = swapOptions({ exerciseId: "seated-figure-four-stretch", minutes: 3 }, library, eligible, ["seated-figure-four-stretch"]);
    expect(options.length).toBeGreaterThan(0);
    for (const option of options) {
      expect(option.movement_tags).not.toContain("kneeling");
      expect(option.body_areas.some((area) => byId.get("seated-figure-four-stretch")!.body_areas.includes(area))).toBe(true);
    }
  });
});

describe("pacing (KAN-17, KAN-18, KAN-23)", () => {
  const now = new Date("2026-11-20T12:00:00Z");
  const base: PacingInput = {
    current: { level: 1, changedAt: new Date("2026-11-01T00:00:00Z") },
    activity: "some",
    daysPerWeek: 3,
    rehab: false,
    planExpired: false,
    now,
    history: { completedLast7Days: 3, maxPainLast7Days: 1, averageEffortLast7Days: 5, flagsLast7Days: 0, recentSoreness: ["mild", null] },
  };

  it("starts from the intake baseline", () => {
    expect(evaluatePacing({ ...base, current: null, activity: "active" })).toMatchObject({ level: 2, changed: true });
    expect(evaluatePacing({ ...base, current: null, activity: "low" }).level).toBe(1);
  });

  it("rises one level, with its reason, after completed sessions with low pain", () => {
    const result = evaluatePacing(base);
    expect(result).toMatchObject({ level: 2, changed: true });
    expect(result.reason).toContain("completed 3 sessions");
  });

  it("rises at most once a week", () => {
    expect(evaluatePacing({ ...base, current: { level: 1, changedAt: new Date("2026-11-17T00:00:00Z") } }).level).toBe(1);
  });

  it("holds for missed sessions, recent pain or hard effort", () => {
    expect(evaluatePacing({ ...base, history: { ...base.history, completedLast7Days: 2 } }).level).toBe(1);
    expect(evaluatePacing({ ...base, history: { ...base.history, maxPainLast7Days: 5 } }).level).toBe(1);
    expect(evaluatePacing({ ...base, history: { ...base.history, averageEffortLast7Days: 9 } }).level).toBe(1);
  });

  it("holds for high soreness and eases back after two high reports or a flag", () => {
    const atTwo = { ...base, current: { level: 2, changedAt: base.current!.changedAt } };
    expect(evaluatePacing({ ...atTwo, history: { ...base.history, recentSoreness: ["high", "mild"] } }).level).toBe(2);
    expect(evaluatePacing({ ...atTwo, history: { ...base.history, recentSoreness: ["high", "high"] } }).level).toBe(1);
    expect(evaluatePacing({ ...atTwo, history: { ...base.history, flagsLast7Days: 1 } }).level).toBe(1);
  });

  it("never progresses rehab users or anyone whose plan has ended", () => {
    expect(evaluatePacing({ ...base, rehab: true }).level).toBe(1);
    const expired = evaluatePacing({ ...base, planExpired: true });
    expect(expired.level).toBe(1);
    expect(expired.reason).toContain("clinician");
  });
});

describe("weight goals (KAN-18)", () => {
  it("refuses fast loss and suggests a realistic pace", () => {
    const result = checkWeightGoal(200, 170, 5);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.message).toContain("at least 15 weeks");
    expect(checkWeightGoal(200, 190, 10).ok).toBe(true);
    expect(checkWeightGoal(200, 110, 100).ok).toBe(false);
  });

  it("catches unsafe goals written as text", () => {
    expect(checkGoalText("I want to lose 30 pounds in a month").ok).toBe(false);
    expect(checkGoalText("lose 10 lbs in 2 days").ok).toBe(false);
    expect(checkGoalText("lose 10 pounds in 10 weeks").ok).toBe(true);
    expect(checkGoalText("get back to hiking").ok).toBe(true);
  });
});

describe("reviewer urgent phrases (KAN-40)", () => {
  it("adds to the built-in list", () => {
    expect(screenUrgent("my vision went blurry and doubled", ["vision went blurry"])).toContain("reviewer_phrase");
    expect(screenUrgent("crushing chest pain", [])).toContain("chest_pain");
  });
});

describe("plan end dates (KAN-10)", () => {
  it("uses the latest date in the plan", () => {
    const enforcement = buildEnforcement([item({ kind: "date", date: "2026-12-01" }), item({ id: "2", kind: "date", date: "2026-11-15" })]);
    expect(enforcement.planEndsOn).toBe("2026-12-01");
  });
});
