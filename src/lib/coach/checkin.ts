import type { Enforcement } from "@/lib/plan/enforcement";
import { extractPainScore, isOverPainLimit } from "@/lib/safety/pain";
import { screenScope } from "@/lib/safety/scope";
import { screenUrgent } from "@/lib/safety/urgent";
import { enforceSelection, eligibleExercises, extractMinutes, ineligibleReason, sessionReason, toSessionItem, type CandidateRules } from "./session";
import type { AiSelection, CheckinOutcome, FocusArea, LibraryExercise, SessionItem } from "./types";

// Rehab sessions center on the clinician's plan, so app additions stay short.
export const REHAB_ADDITION_MAX_MINUTES = 5;

export type QuickInputs = {
  minutes: number | null;
  energy: "low" | "ok" | "high" | null;
  soreness: "none" | "mild" | "moderate" | "high" | null;
  pain: number | null;
  keepEasy: boolean;
};

export const NO_QUICK_INPUTS: QuickInputs = { minutes: null, energy: null, soreness: null, pain: null, keepEasy: false };

// "coach" asks the AI to choose. A routine skips the AI but goes through every other check.
export type CheckinMode =
  | { kind: "coach" }
  | { kind: "routine"; source: "fallback" | "repeat" | "routine"; name: string; exerciseIds: readonly string[] };

export type CheckinInput = {
  text: string;
  quick: QuickInputs;
  followupAsked: boolean;
  mode: CheckinMode;
  tracks: readonly string[];
  intake: {
    equipment: readonly string[];
    minutesPerSession: number;
    clearanceRequired: boolean;
    clearanceConfirmed: boolean;
  } | null;
  enforcement: Enforcement;
  library: readonly LibraryExercise[];
  doneThisWeek: Readonly<Record<string, number>>;
  // Prescribed exercises done today, in the user's time zone (KAN-49). Optional for older callers.
  doneToday?: Readonly<Record<string, number>>;
  level: number;
  extraUrgentPhrases: readonly string[];
  // The user's favorite and hidden exercises (KAN-51). Optional for older callers.
  favorites?: ReadonlySet<string>;
  hidden?: ReadonlySet<string>;
};

export type SelectExercises = (args: {
  text: string;
  candidates: readonly LibraryExercise[];
  favorites?: ReadonlySet<string>;
  maxMinutes: number;
}) => Promise<AiSelection>;

const PAIN_MENTIONED = /\b(pain|painful|hurt|hurts|hurting|ache|aches|aching|sore|soreness)\b/i;

// What code knows about today before the AI runs, from quick inputs first, then the text.
export function readCheckin(text: string, quick: QuickInputs) {
  const textPain = extractPainScore(text);
  const pain = quick.pain === null && textPain === null ? null : Math.max(quick.pain ?? -1, textPain ?? -1);
  return {
    minutes: quick.minutes ?? extractMinutes(text),
    pain,
    painMentioned: pain !== null || PAIN_MENTIONED.test(text),
  };
}

// Narrows the eligible list to suit today: gentler choices when tired, sore or asked for, and
// nothing above the user's progression level.
export function todaysRules(quick: QuickInputs, level: number) {
  const gentleOnly = quick.keepEasy || quick.energy === "low" || quick.soreness === "high";
  const maxLevel = gentleOnly ? 1 : quick.soreness === "moderate" ? Math.min(level, 2) : level;
  return { gentleOnly, maxLevel };
}

// Rules run in a fixed order: code screens first, the AI only picks from what's left,
// and code checks the AI's answer before the user sees anything.
export async function runCheckin(input: CheckinInput, selectExercises: SelectExercises): Promise<CheckinOutcome> {
  const { text, quick, tracks, intake, enforcement, library, doneThisWeek, mode } = input;
  const stated = readCheckin(text, quick);

  const urgent = screenUrgent(text, input.extraUrgentPhrases);
  if (urgent.length > 0) return { kind: "urgent", codes: urgent };

  if (stated.pain !== null && isOverPainLimit(stated.pain, enforcement.painLimit)) {
    return { kind: "pain_flag", score: stated.pain, limit: enforcement.painLimit, fromClinician: enforcement.painLimitFromClinician };
  }

  const scope = screenScope(text);
  if (scope.length > 0) return { kind: "out_of_scope", codes: scope };

  if (!intake) return { kind: "needs_intake" };
  if (intake.clearanceRequired && !intake.clearanceConfirmed) return { kind: "needs_clearance" };

  const rehab = tracks.includes("rehab");
  if (rehab && !enforcement.hasConfirmedPlan) return { kind: "needs_plan" };

  // At most one follow-up, and only before the AI would run.
  const missing = [
    ...(stated.minutes === null ? (["minutes"] as const) : []),
    ...(!stated.painMentioned ? (["pain"] as const) : []),
  ];
  if (mode.kind === "coach" && !input.followupAsked && missing.length > 0) {
    return { kind: "needs_followup", missing: [...missing] };
  }

  const metNames: string[] = [];
  const prescribedItems: SessionItem[] = [];
  if (rehab) {
    for (const rx of enforcement.prescribed) {
      const metToday = rx.perDay !== null && (input.doneToday?.[rx.key] ?? 0) >= rx.perDay;
      const metThisWeek = rx.perWeek !== null && (doneThisWeek[rx.key] ?? 0) >= rx.perWeek;
      if (metToday || metThisWeek) {
        metNames.push(rx.name);
      } else {
        prescribedItems.push({ key: rx.key, source: "prescribed", name: rx.name, dose: rx.dose, perWeek: rx.perWeek, perDay: rx.perDay, sourceQuote: rx.sourceQuote });
      }
    }
  }

  const today = todaysRules(quick, input.level);
  const rules = {
    blockedTags: enforcement.blockedTags,
    blockAllAdditions: enforcement.blockAllAdditions,
    equipment: intake.equipment,
    rehab,
    maxLevel: today.maxLevel,
    gentleOnly: today.gentleOnly,
  };
  const hidden = input.hidden ?? new Set<string>();
  const favorites = input.favorites ?? new Set<string>();
  const candidates = eligibleExercises(library, { ...rules, hidden });

  if (library.length === 0 && prescribedItems.length === 0) return { kind: "library_empty" };

  const available = Math.min(stated.minutes ?? intake.minutesPerSession, 120);
  const additionLimit = rehab ? Math.min(available, REHAB_ADDITION_MAX_MINUTES) : available;
  const reasonBase = {
    minutes: available,
    quick,
    level: today.maxLevel,
    restricted: enforcement.blockedTags.length > 0 || enforcement.blockAllAdditions,
    rehab,
  };

  if (candidates.length === 0) {
    if (prescribedItems.length > 0) {
      return {
        kind: "session", source: mode.kind === "coach" ? "coach" : mode.source, focus: "full body", minutes: 0,
        painScore: stated.pain, items: prescribedItems, removedIds: [], metNames, level: today.maxLevel,
        reason: sessionReason({ ...reasonBase, focus: "full body", routineLabel: null }),
      };
    }
    if (metNames.length > 0) return { kind: "plan_met", metNames };
    // Say so when the user's own hidden list is what leaves nothing, rather than ignoring it.
    if (hidden.size > 0 && eligibleExercises(library, rules).length > 0) return { kind: "all_hidden" };
    return { kind: "no_compliant_session" };
  }

  let selection: AiSelection;
  if (mode.kind === "routine") {
    selection = { minutes_available: null, pain_score: null, focus_area: "full body", urgent_concern: false, out_of_scope: false, exercise_ids: [...mode.exerciseIds] };
  } else {
    try {
      selection = await selectExercises({ text: describeCheckin(text, quick), candidates, maxMinutes: additionLimit, favorites });
    } catch (error) {
      return { kind: "ai_failed", reason: error instanceof Error && "reason" in error ? String(error.reason) : "unavailable" };
    }
  }

  // The AI can only add caution here. It can never clear a flag raised above.
  if (selection.urgent_concern) return { kind: "urgent", codes: ["ai_flagged"] };
  const painScore = Math.max(stated.pain ?? -1, selection.pain_score ?? -1);
  if (isOverPainLimit(painScore, enforcement.painLimit)) {
    return { kind: "pain_flag", score: painScore, limit: enforcement.painLimit, fromClinician: enforcement.painLimitFromClinician };
  }
  if (selection.out_of_scope) return { kind: "out_of_scope", codes: ["ai_flagged"] };

  const maxMinutes = stated.minutes !== null || selection.minutes_available === null
    ? additionLimit
    : Math.min(selection.minutes_available, additionLimit);
  const focus: FocusArea = selection.focus_area;

  // A routine keeps only the listed exercises that pass; the AI's picks can be topped up.
  const { exercises, removedIds } = mode.kind === "routine"
    ? enforceSelection(mode.exerciseIds, candidates.filter((exercise) => mode.exerciseIds.includes(exercise.id)), maxMinutes, focus)
    : enforceSelection(selection.exercise_ids, candidates, maxMinutes, focus);

  // Favorites that passed every rule fill any time left over, so they come up more often.
  if (mode.kind === "coach") {
    let spare = maxMinutes - exercises.reduce((sum, exercise) => sum + exercise.minutes, 0);
    for (const exercise of candidates) {
      if (favorites.has(exercise.id) && !exercises.includes(exercise) && exercise.minutes <= spare) {
        exercises.push(exercise);
        spare -= exercise.minutes;
      }
    }
  }
  const favoritesNote = leftOutFavorites(library, favorites, exercises, rules, hidden);
  const routineNote = mode.kind === "routine" && mode.source === "routine" ? leftOutOfRoutine(mode.exerciseIds, library, exercises, rules, hidden) : null;
  const items: SessionItem[] = [...prescribedItems, ...exercises.map((exercise) => toSessionItem(exercise, rehab))];

  if (items.length === 0) {
    return metNames.length > 0 ? { kind: "plan_met", metNames } : { kind: "no_compliant_session" };
  }

  return {
    kind: "session",
    source: mode.kind === "coach" ? "coach" : mode.source,
    focus,
    minutes: exercises.reduce((sum, exercise) => sum + exercise.minutes, 0),
    painScore: painScore >= 0 ? painScore : null,
    items,
    removedIds: mode.kind === "routine" ? [] : removedIds,
    metNames,
    level: today.maxLevel,
    reason: [sessionReason({ ...reasonBase, minutes: Math.min(available, maxMinutes), focus, routineLabel: mode.kind === "routine" ? routineLabel(mode) : null }), favoritesNote, routineNote]
      .filter(Boolean)
      .join(" "),
  };
}

function routineLabel(mode: Extract<CheckinMode, { kind: "routine" }>): string {
  return mode.source === "routine" ? `Your routine "${mode.name}", rechecked against today's limits.` : `${mode.name}, because the coach was unavailable.`;
}

// Says which of a user's own routine exercises were left out today, and why (KAN-52).
function leftOutOfRoutine(
  ids: readonly string[],
  library: readonly LibraryExercise[],
  chosen: readonly LibraryExercise[],
  rules: CandidateRules,
  hidden: ReadonlySet<string>,
): string | null {
  const notes = ids.flatMap((id) => {
    const exercise = library.find((candidate) => candidate.id === id);
    if (!exercise) return ["an exercise that's no longer approved"];
    if (chosen.includes(exercise)) return [];
    const why = hidden.has(id) ? "you hid it" : (ineligibleReason(exercise, rules) ?? "it didn't fit today's time");
    return [`${exercise.name} (${why})`];
  });
  return notes.length > 0 ? `Left out today: ${notes.join(", ")}.` : null;
}

// One short sentence on favorites that didn't make it into today's session, and why.
function leftOutFavorites(
  library: readonly LibraryExercise[],
  favorites: ReadonlySet<string>,
  chosen: readonly LibraryExercise[],
  rules: CandidateRules,
  hidden: ReadonlySet<string>,
): string | null {
  const missing = library.filter((exercise) => favorites.has(exercise.id) && !hidden.has(exercise.id) && !chosen.includes(exercise));
  if (missing.length === 0) return null;
  const notes = missing.slice(0, 2).map((exercise) => `${exercise.name} (${ineligibleReason(exercise, rules) ?? "didn't fit today's time"})`);
  const more = missing.length > 2 ? `, and ${missing.length - 2} more` : "";
  return `Favorites left out: ${notes.join(", ")}${more}.`;
}

// The text the AI reads: the user's words plus their quick inputs.
export function describeCheckin(text: string, quick: QuickInputs): string {
  const parts = [
    quick.minutes !== null ? `Time available: ${quick.minutes} minutes.` : null,
    quick.energy ? `Energy: ${quick.energy}.` : null,
    quick.soreness ? `Soreness: ${quick.soreness}.` : null,
    quick.pain !== null ? `Pain: ${quick.pain}/10.` : null,
    quick.keepEasy ? "Wants an easy day." : null,
    text || null,
  ];
  return parts.filter(Boolean).join(" ");
}
