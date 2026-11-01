import type { Enforcement } from "@/lib/plan/enforcement";
import { extractPainScore, isOverPainLimit } from "@/lib/safety/pain";
import { screenScope } from "@/lib/safety/scope";
import { screenUrgent } from "@/lib/safety/urgent";
import { enforceSelection, eligibleExercises, extractMinutes, toSessionItem } from "./session";
import type { AiSelection, CheckinOutcome, LibraryExercise, SessionItem } from "./types";

// Rehab sessions center on the clinician's plan, so app additions stay short.
export const REHAB_ADDITION_MAX_MINUTES = 5;

export type CheckinInput = {
  text: string;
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
};

export type SelectExercises = (args: {
  text: string;
  candidates: readonly LibraryExercise[];
  maxMinutes: number;
}) => Promise<AiSelection>;

// Rules run in a fixed order: code screens first, the AI only picks from what's left,
// and code checks the AI's answer before the user sees anything.
export async function runCheckin(input: CheckinInput, selectExercises: SelectExercises): Promise<CheckinOutcome> {
  const { text, tracks, intake, enforcement, library, doneThisWeek } = input;

  const urgent = screenUrgent(text);
  if (urgent.length > 0) return { kind: "urgent", codes: urgent };

  const statedPain = extractPainScore(text);
  if (statedPain !== null && isOverPainLimit(statedPain, enforcement.painLimit)) {
    return { kind: "pain_flag", score: statedPain, limit: enforcement.painLimit, fromClinician: enforcement.painLimitFromClinician };
  }

  const scope = screenScope(text);
  if (scope.length > 0) return { kind: "out_of_scope", codes: scope };

  if (!intake) return { kind: "needs_intake" };
  if (intake.clearanceRequired && !intake.clearanceConfirmed) return { kind: "needs_clearance" };

  const rehab = tracks.includes("rehab");
  if (rehab && !enforcement.hasConfirmedPlan) return { kind: "needs_plan" };

  const metNames: string[] = [];
  const prescribedItems: SessionItem[] = [];
  if (rehab) {
    for (const rx of enforcement.prescribed) {
      if (rx.perWeek !== null && (doneThisWeek[rx.key] ?? 0) >= rx.perWeek) {
        metNames.push(rx.name);
      } else {
        prescribedItems.push({
          key: rx.key,
          source: "prescribed",
          name: rx.name,
          dose: rx.dose,
          perWeek: rx.perWeek,
          sourceQuote: rx.sourceQuote,
        });
      }
    }
  }

  const candidates = eligibleExercises(library, {
    blockedTags: enforcement.blockedTags,
    blockAllAdditions: enforcement.blockAllAdditions,
    equipment: intake.equipment,
    rehab,
  });

  if (library.length === 0 && prescribedItems.length === 0) return { kind: "library_empty" };

  const statedMinutes = extractMinutes(text);
  const available = Math.min(statedMinutes ?? intake.minutesPerSession, 120);
  const additionLimit = rehab ? Math.min(available, REHAB_ADDITION_MAX_MINUTES) : available;

  if (candidates.length === 0) {
    if (prescribedItems.length > 0) {
      return { kind: "session", focus: "full body", minutes: 0, painScore: statedPain, items: prescribedItems, removedIds: [], metNames };
    }
    return metNames.length > 0 ? { kind: "plan_met", metNames } : { kind: "no_compliant_session" };
  }

  let selection: AiSelection;
  try {
    selection = await selectExercises({ text, candidates, maxMinutes: additionLimit });
  } catch (error) {
    return { kind: "ai_failed", reason: error instanceof Error && "reason" in error ? String(error.reason) : "unavailable" };
  }

  // The AI can only add caution here. It can never clear a flag raised above.
  if (selection.urgent_concern) return { kind: "urgent", codes: ["ai_flagged"] };
  const painScore = Math.max(statedPain ?? -1, selection.pain_score ?? -1);
  if (isOverPainLimit(painScore, enforcement.painLimit)) {
    return { kind: "pain_flag", score: painScore, limit: enforcement.painLimit, fromClinician: enforcement.painLimitFromClinician };
  }
  if (selection.out_of_scope) return { kind: "out_of_scope", codes: ["ai_flagged"] };

  const maxMinutes = statedMinutes !== null || selection.minutes_available === null
    ? additionLimit
    : Math.min(selection.minutes_available, additionLimit);

  const { exercises, removedIds } = enforceSelection(selection.exercise_ids, candidates, maxMinutes, selection.focus_area);
  const items: SessionItem[] = [...prescribedItems, ...exercises.map((exercise) => toSessionItem(exercise, rehab))];

  if (items.length === 0) {
    return metNames.length > 0 ? { kind: "plan_met", metNames } : { kind: "no_compliant_session" };
  }

  return {
    kind: "session",
    focus: selection.focus_area,
    minutes: exercises.reduce((sum, exercise) => sum + exercise.minutes, 0),
    painScore: painScore >= 0 ? painScore : null,
    items,
    removedIds,
    metNames,
  };
}
