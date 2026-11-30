import { describe, expect, it, vi } from "vitest";
import { EXERCISES } from "../../content/exercises";
import { NO_QUICK_INPUTS, runCheckin, type CheckinInput, type SelectExercises } from "@/lib/coach/checkin";
import type { AiSelection, LibraryExercise } from "@/lib/coach/types";
import { buildEnforcement, NO_PLAN_ENFORCEMENT } from "@/lib/plan/enforcement";
import type { PlanItem } from "@/lib/plan/types";

const library: LibraryExercise[] = EXERCISES.map((exercise) => ({ ...exercise, version: 1 }));

function input(overrides: Partial<CheckinInput> = {}): CheckinInput {
  return {
    text: "Feeling okay, I have 15 minutes.",
    tracks: ["prehab"],
    intake: { equipment: ["chair", "wall"], minutesPerSession: 15, clearanceRequired: false, clearanceConfirmed: false },
    enforcement: NO_PLAN_ENFORCEMENT,
    library,
    doneThisWeek: {},
    quick: NO_QUICK_INPUTS,
    followupAsked: true,
    mode: { kind: "coach" },
    level: 3,
    extraUrgentPhrases: [],
    ...overrides,
  };
}

function selection(overrides: Partial<AiSelection> = {}): AiSelection {
  return {
    minutes_available: 15,
    pain_score: null,
    focus_area: "hips",
    urgent_concern: false,
    out_of_scope: false,
    exercise_ids: ["standing-hip-circles", "seated-figure-four-stretch"],
    ...overrides,
  };
}

const ai = (result: AiSelection): SelectExercises => vi.fn(async () => result);
const planItem = (overrides: Partial<PlanItem>): PlanItem => ({
  id: "1", kind: "restriction", text: "x", source_quote: "x", unclear: false, blocked_tags: [], per_week: null, per_day: null, pain_limit: null, dose: null, date: null, ...overrides,
});

describe("safety screening before the AI", () => {
  it.each([
    "I have chest pain and 15 minutes",
    "Sudden weakness in my left arm",
    "I fainted this morning",
    "I lost bladder control after my back gave out",
    "I don't want to be alive anymore",
  ])("treats %j as urgent, with no workout and no AI call", async (text) => {
    const select = ai(selection());
    const outcome = await runCheckin(input({ text }), select);
    expect(outcome.kind).toBe("urgent");
    expect(select).not.toHaveBeenCalled();
  });

  it("screens urgent symptoms when the AI is down", async () => {
    const select: SelectExercises = async () => { throw new Error("down"); };
    const outcome = await runCheckin(input({ text: "crushing chest pain" }), select);
    expect(outcome.kind).toBe("urgent");
  });

  it("flags pain above the default limit before the AI runs", async () => {
    const select = ai(selection());
    const outcome = await runCheckin(input({ text: "My knee pain is 7/10 today" }), select);
    expect(outcome).toMatchObject({ kind: "pain_flag", score: 7, limit: 4, fromClinician: false });
    expect(select).not.toHaveBeenCalled();
  });

  it("uses the clinician's limit when there is one", async () => {
    const enforcement = buildEnforcement([planItem({ kind: "pain_limit", pain_limit: 2 })]);
    const outcome = await runCheckin(input({ text: "pain 3 out of 10", enforcement }), ai(selection()));
    expect(outcome).toMatchObject({ kind: "pain_flag", limit: 2, fromClinician: true });
  });

  it("doesn't let the AI clear a pain flag or lower the score", async () => {
    const outcome = await runCheckin(input({ text: "pain is 9/10" }), ai(selection({ pain_score: 0 })));
    expect(outcome.kind).toBe("pain_flag");
  });

  it("lets the AI add caution that code missed", async () => {
    expect((await runCheckin(input(), ai(selection({ urgent_concern: true })))).kind).toBe("urgent");
    expect((await runCheckin(input(), ai(selection({ pain_score: 8 })))).kind).toBe("pain_flag");
    expect((await runCheckin(input(), ai(selection({ out_of_scope: true })))).kind).toBe("out_of_scope");
  });

  it.each(["Is this a torn meniscus?", "Can you read my MRI results?", "Should I take ibuprofen before I exercise?", "Should I push through the pain?", "When will I recover?"])(
    "declines %j",
    async (text) => {
      const select = ai(selection());
      expect((await runCheckin(input({ text }), select)).kind).toBe("out_of_scope");
      expect(select).not.toHaveBeenCalled();
    },
  );
});

describe("gates", () => {
  it("won't generate a session until clearance is confirmed", async () => {
    const intake = { equipment: ["chair"], minutesPerSession: 15, clearanceRequired: true, clearanceConfirmed: false };
    expect((await runCheckin(input({ intake }), ai(selection()))).kind).toBe("needs_clearance");
  });

  it("asks rehab users for a confirmed plan first", async () => {
    expect((await runCheckin(input({ tracks: ["rehab"] }), ai(selection()))).kind).toBe("needs_plan");
  });

  it("reports an empty library", async () => {
    expect((await runCheckin(input({ library: [] }), ai(selection()))).kind).toBe("library_empty");
  });

  it("returns a clear failure and no partial session when the AI fails", async () => {
    const failure = Object.assign(new Error("x"), { reason: "timeout" });
    const outcome = await runCheckin(input(), async () => { throw failure; });
    expect(outcome).toEqual({ kind: "ai_failed", reason: "timeout" });
  });
});

describe("the final check on every session", () => {
  it("removes an exercise that breaks a restriction, replaces it and reports it", async () => {
    const enforcement = buildEnforcement([planItem({ text: "No kneeling", blocked_tags: ["kneeling"] })]);
    const select = ai(selection({ exercise_ids: ["half-kneeling-hip-flexor-stretch", "standing-hip-circles"] }));
    const outcome = await runCheckin(input({ enforcement }), select);
    if (outcome.kind !== "session") throw new Error(outcome.kind);
    expect(outcome.removedIds).toEqual(["half-kneeling-hip-flexor-stretch"]);
    const ids = outcome.items.map((item) => item.key);
    expect(ids).not.toContain("lib:half-kneeling-hip-flexor-stretch");
    expect(ids.length).toBeGreaterThanOrEqual(2);
  });

  it("removes made-up exercise ids", async () => {
    const outcome = await runCheckin(input(), ai(selection({ exercise_ids: ["jump-squats-of-doom"] })));
    if (outcome.kind !== "session") throw new Error(outcome.kind);
    expect(outcome.removedIds).toEqual(["jump-squats-of-doom"]);
    expect(outcome.items.every((item) => item.source === "library")).toBe(true);
  });

  it("never goes over the time available", async () => {
    const ids = library.map((exercise) => exercise.id);
    const outcome = await runCheckin(input({ text: "I have 5 minutes" }), ai(selection({ exercise_ids: ids })));
    if (outcome.kind !== "session") throw new Error(outcome.kind);
    expect(outcome.minutes).toBeLessThanOrEqual(5);
  });

  it("says so when no compliant session is possible", async () => {
    const enforcement = buildEnforcement([planItem({ text: "Do not exercise", blocked_tags: [] })]);
    expect(enforcement.blockAllAdditions).toBe(true);
    const select = ai(selection());
    const outcome = await runCheckin(input({ enforcement }), select);
    expect(outcome.kind).toBe("no_compliant_session");
    expect(select).not.toHaveBeenCalled();
  });

  it("keeps a session focused on the area the user named", async () => {
    const outcome = await runCheckin(input(), ai(selection({ exercise_ids: ["wall-shoulder-squeeze"] })));
    if (outcome.kind !== "session") throw new Error(outcome.kind);
    const first = library.find((exercise) => `lib:${exercise.id}` === outcome.items[0]?.key);
    expect(first?.body_areas).toContain("hips");
  });
});

describe("rehab plans", () => {
  const plan = [
    planItem({ id: "rx1", kind: "prescribed_exercise", text: "Heel slides", dose: "2 sets of 10", per_week: 3, source_quote: "heel slides 2x10, 3x/week" }),
    planItem({ id: "r1", text: "No deep knee bends", blocked_tags: ["deep_knee_bend"] }),
  ];

  it("shows prescribed work as prescribed and labels additions", async () => {
    const outcome = await runCheckin(
      input({ tracks: ["rehab"], enforcement: buildEnforcement(plan) }),
      ai(selection({ exercise_ids: ["standing-hip-circles"] })),
    );
    if (outcome.kind !== "session") throw new Error(outcome.kind);
    expect(outcome.items[0]).toMatchObject({ source: "prescribed", name: "Heel slides", dose: "2 sets of 10", perWeek: 3 });
    expect(outcome.items[1]).toMatchObject({ source: "library", isAddition: true });
  });

  it("can't raise frequency beyond the plan", async () => {
    const outcome = await runCheckin(
      input({ tracks: ["rehab"], enforcement: buildEnforcement(plan), doneThisWeek: { "rx:rx1": 3 } }),
      ai(selection({ exercise_ids: ["standing-hip-circles"] })),
    );
    if (outcome.kind !== "session") throw new Error(outcome.kind);
    expect(outcome.items.some((item) => item.source === "prescribed")).toBe(false);
    expect(outcome.metNames).toEqual(["Heel slides"]);
  });

  it("only adds short, gentle exercises, so load can't rise", async () => {
    const outcome = await runCheckin(
      input({ text: "I have an hour", tracks: ["rehab"], enforcement: buildEnforcement(plan) }),
      ai(selection({ minutes_available: 60, exercise_ids: ["glute-bridge", "sit-to-stand", "standing-hip-circles", "seated-trunk-rotation", "cat-cow"] })),
    );
    if (outcome.kind !== "session") throw new Error(outcome.kind);
    const keys = outcome.items.map((item) => item.key);
    expect(keys).not.toContain("lib:glute-bridge");
    expect(keys).not.toContain("lib:sit-to-stand");
    expect(outcome.minutes).toBeLessThanOrEqual(5);
  });

  it("never offers the AI an addition under an unclear restriction, even one with tags", async () => {
    const enforcement = buildEnforcement([...plan, planItem({ id: "r2", text: "Go easy on the shoulder", blocked_tags: ["shoulder_loading"], unclear: true })]);
    const select = ai(selection({ exercise_ids: ["wall-shoulder-squeeze"] }));
    const outcome = await runCheckin(input({ tracks: ["rehab"], enforcement }), select);
    if (outcome.kind !== "session") throw new Error(outcome.kind);
    expect(select).not.toHaveBeenCalled();
    expect(outcome.items.every((item) => item.source === "prescribed")).toBe(true);
  });

  it("shows only prescribed work when additions are blocked", async () => {
    const enforcement = buildEnforcement([...plan, planItem({ id: "r2", text: "Take it easy", blocked_tags: [] })]);
    const select = ai(selection());
    const outcome = await runCheckin(input({ tracks: ["rehab"], enforcement }), select);
    if (outcome.kind !== "session") throw new Error(outcome.kind);
    expect(outcome.items.map((item) => item.source)).toEqual(["prescribed"]);
    expect(select).not.toHaveBeenCalled();
  });
});
