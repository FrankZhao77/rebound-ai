import { afterEach, describe, expect, it, vi } from "vitest";
import { EXERCISES } from "../../content/exercises";
import { extractMinutes, violatesRestrictions } from "@/lib/coach/session";
import { logError, logEvent } from "@/lib/log";
import { buildEnforcement, quoteAppearsInSource, tagsFromRestrictionText } from "@/lib/plan/enforcement";
import { toDraftItems } from "@/lib/plan/extract";
import type { PlanItem } from "@/lib/plan/types";
import { needsClearance } from "@/lib/safety/concerning";
import { DEFAULT_PAIN_LIMIT, extractPainScore } from "@/lib/safety/pain";
import { MOVEMENT_TAGS, isMovementTag } from "@/lib/safety/tags";

const item = (overrides: Partial<PlanItem>): PlanItem => ({
  id: "1", kind: "restriction", text: "x", source_quote: "", unclear: false, blocked_tags: [], per_week: null, per_day: null, pain_limit: null, dose: null, date: null, ...overrides,
});

describe("extractPainScore", () => {
  it.each([
    ["pain is 7/10", 7],
    ["knee pain 6 out of 10", 6],
    ["my back hurts, about a 5", 5],
    ["soreness 3/10", 3],
    ["sharp pain in my knee", 8],
    ["excruciating pain", 8],
    ["pain 2/10 but later pain 6/10", 6],
  ])("reads %j as %i", (text, score) => expect(extractPainScore(text)).toBe(score));

  it.each(["I have 15 minutes", "energy is 3/10", "my hips feel tight", "hip pain for 15 minutes yesterday"])(
    "finds no pain score in %j",
    (text) => expect(extractPainScore(text)).toBeNull(),
  );
});

describe("extractMinutes", () => {
  it.each([["I have 15 minutes", 15], ["20 min today", 20], ["half an hour", 30], ["an hour", 60], ["2 hours", 120], ["no idea", null]])(
    "reads %j as %s",
    (text, minutes) => expect(extractMinutes(text)).toBe(minutes),
  );
});

describe("restrictions", () => {
  it.each([
    ["No overhead lifting", "overhead_arm"],
    ["Avoid deep squats", "deep_knee_bend"],
    ["no kneeling for 6 weeks", "kneeling"],
    ["Avoid twisting your back", "spine_rotation"],
    ["Non weight bearing on the left leg", "weight_bearing_lower"],
    ["No running or jumping", "impact"],
  ])("maps %j to %s without the AI", (text, tag) => {
    expect(tagsFromRestrictionText(text)).toContain(tag);
  });

  it("adds keyword tags even when the AI tagged nothing", () => {
    expect(buildEnforcement([item({ text: "No kneeling" })]).blockedTags).toContain("kneeling");
  });

  it("blocks all additions when a restriction can't be mapped", () => {
    expect(buildEnforcement([item({ text: "Be careful with it" })]).blockAllAdditions).toBe(true);
  });

  it("blocks all additions when a mapped restriction is unclear", () => {
    const unclear = item({ text: "Go easy on the shoulder", blocked_tags: ["shoulder_loading"], unclear: true });
    expect(buildEnforcement([unclear]).blockAllAdditions).toBe(true);
    expect(buildEnforcement([{ ...unclear, unclear: false }]).blockAllAdditions).toBe(false);
  });

  it("only unclear restrictions block additions, not other unclear items", () => {
    expect(buildEnforcement([item({ kind: "frequency", per_week: 3, unclear: true })]).blockAllAdditions).toBe(false);
  });

  it("every library entry carrying a blocked tag is rejected", () => {
    for (const exercise of EXERCISES) {
      for (const tag of exercise.movement_tags) {
        expect(violatesRestrictions({ ...exercise, version: 1 }, [tag])).toBe(true);
      }
    }
  });
});

describe("cautious handling of clinician items", () => {
  it("picks the lowest of several pain limits", () => {
    const limits = [item({ kind: "pain_limit", pain_limit: 5 }), item({ kind: "pain_limit", pain_limit: 3 })];
    expect(buildEnforcement(limits).painLimit).toBe(3);
  });

  it("caps an unclear pain limit at the reviewed default", () => {
    const enforcement = buildEnforcement([item({ kind: "pain_limit", pain_limit: 8, unclear: true })]);
    expect(enforcement.painLimit).toBe(DEFAULT_PAIN_LIMIT);
    expect(enforcement.painLimitFromClinician).toBe(false);
  });

  it("uses the default when the plan has no pain limit", () => {
    expect(buildEnforcement([]).painLimit).toBe(DEFAULT_PAIN_LIMIT);
  });

  it("applies a general frequency to prescribed exercises without their own", () => {
    const enforcement = buildEnforcement([
      item({ kind: "frequency", per_week: 3 }),
      item({ id: "2", kind: "prescribed_exercise", text: "Heel slides" }),
    ]);
    expect(enforcement.prescribed[0]?.perWeek).toBe(3);
  });
});

describe("extracted drafts", () => {
  const source = "No kneeling for  six weeks. Heel slides twice a day.";
  const raw = (overrides: object) => ({
    is_clinical_instructions: true,
    items: [{ kind: "restriction" as const, text: "No kneeling", source_quote: "No kneeling for six weeks.", unclear: false, blocked_tags: [], per_week: null, per_day: null, pain_limit: null, dose: null, date: null, ...overrides }],
  });

  it("accepts quotes despite spacing differences", () => {
    expect(quoteAppearsInSource("no kneeling for six weeks", source)).toBe(true);
    const [draft] = toDraftItems(raw({}), source, () => "id");
    expect(draft).toMatchObject({ unclear: false, source_quote: "No kneeling for six weeks." });
  });

  it("marks an item unclear when its quote isn't in the text", () => {
    const [draft] = toDraftItems(raw({ source_quote: "You may lift heavy weights" }), source, () => "id");
    expect(draft).toMatchObject({ unclear: true, source_quote: "" });
  });

  it("adds tags the AI missed", () => {
    expect(toDraftItems(raw({}), source, () => "id")[0]?.blocked_tags).toContain("kneeling");
  });

  it("drops out-of-range numbers", () => {
    const [draft] = toDraftItems(raw({ kind: "pain_limit", pain_limit: 50, per_week: 99 }), source, () => "id");
    expect(draft).toMatchObject({ pain_limit: null, per_week: null });
  });
});

describe("clearance", () => {
  it("requires clearance for concerning conditions or history", () => {
    expect(needsClearance(["heart"], "")).toBe(true);
    expect(needsClearance([], "I had knee surgery last month")).toBe(true);
    expect(needsClearance([], "Sprained ankle in high school sports? No issues since")).toBe(false);
  });
});

// A rough Flesch-Kincaid grade, enough to catch cues that drift above an 8th-grade level.
function gradeLevel(text: string): number {
  const sentences = text.split(/[.!?]+/).filter((part) => part.trim()).length;
  const words = text.match(/[a-zA-Z'-]+/g) ?? [];
  const syllables = words.reduce((sum, word) => {
    const groups = word.toLowerCase().replace(/e$/, "").match(/[aeiouy]+/g);
    return sum + Math.max(groups?.length ?? 1, 1);
  }, 0);
  return 0.39 * (words.length / sentences) + 11.8 * (syllables / words.length) - 15.59;
}

describe("the exercise library", () => {
  it("has about 40 complete entries with valid tags", () => {
    expect(EXERCISES.length).toBe(40);
    expect(EXERCISES.every((exercise) => [1, 2, 3].includes(exercise.level))).toBe(true);
    expect(new Set(EXERCISES.map((exercise) => exercise.id)).size).toBe(EXERCISES.length);
    for (const exercise of EXERCISES) {
      expect(exercise.steps.length).toBeGreaterThan(0);
      expect(exercise.dose && exercise.easier && exercise.stop_when).toBeTruthy();
      expect(exercise.contraindications.length).toBeGreaterThan(0);
      expect(exercise.movement_tags.every(isMovementTag)).toBe(true);
    }
    expect(Object.keys(MOVEMENT_TAGS).length).toBeGreaterThan(0);
  });

  it("can fill a 15-minute hip mobility session", () => {
    const hips = EXERCISES.filter((exercise) => exercise.body_areas.includes("hips") && exercise.category === "mobility");
    expect(hips.length).toBeGreaterThanOrEqual(3);
  });

  it.each(EXERCISES.map((exercise) => [exercise.name, exercise] as const))("%s reads at about an 8th-grade level", (_, exercise) => {
    const text = [...exercise.steps, exercise.easier, exercise.stop_when].join(" ");
    expect(gradeLevel(text)).toBeLessThanOrEqual(8.5);
  });
});

describe("logs", () => {
  afterEach(() => vi.restoreAllMocks());

  it("strips anything that looks like free text", () => {
    const info = vi.spyOn(console, "info").mockImplementation(() => {});
    logEvent("test", { kind: "pain_limit", detail: "My knee hurts badly, chest pain, took 2 ibuprofen!" });
    const line = String(info.mock.calls[0]?.[0]);
    expect(line).toContain("pain_limit");
    expect(line).not.toContain("knee");
  });

  it("keeps error messages out", () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    logError("test", new Error("user wrote: my knee hurts"));
    expect(String(error.mock.calls[0]?.[0])).not.toContain("knee");
  });
});
