import type { MovementTag } from "@/lib/safety/tags";
import type { FocusArea, LibraryExercise, SessionItem } from "./types";

export function extractMinutes(text: string): number | null {
  const minutes = text.match(/\b(\d{1,3})\s*-?\s*(?:minutes?|mins?|m)\b/i);
  if (minutes) return Number(minutes[1]);
  const hours = text.match(/\b(\d)\s*-?\s*(?:hours?|hrs?)\b/i);
  if (hours) return Number(hours[1]) * 60;
  if (/\bhalf (?:an )?hour\b/i.test(text)) return 30;
  if (/\b(?:an|one) hour\b/i.test(text)) return 60;
  return null;
}

export function violatesRestrictions(exercise: LibraryExercise, blockedTags: readonly MovementTag[]): boolean {
  return exercise.movement_tags.some((tag) => (blockedTags as readonly string[]).includes(tag));
}

export type CandidateRules = {
  blockedTags: readonly MovementTag[];
  blockAllAdditions: boolean;
  equipment: readonly string[];
  rehab: boolean;
};

// Everything the AI is allowed to choose from. Rehab users only get gentle additions, so the
// app can't raise load beyond what their clinician prescribed.
export function eligibleExercises(library: readonly LibraryExercise[], rules: CandidateRules): LibraryExercise[] {
  if (rules.blockAllAdditions) return [];
  return library.filter(
    (exercise) =>
      !violatesRestrictions(exercise, rules.blockedTags) &&
      exercise.equipment.every((item) => rules.equipment.includes(item)) &&
      (!rules.rehab || (exercise.low_intensity && exercise.category !== "strength")),
  );
}

function coversFocus(exercise: LibraryExercise, focus: FocusArea): boolean {
  return focus === "full body" || exercise.body_areas.includes(focus);
}

// The final check on every session: code, not the AI, decides what the user sees.
// Anything not on the eligible list is removed and replaced where possible.
export function enforceSelection(
  selectedIds: readonly string[],
  eligible: readonly LibraryExercise[],
  maxMinutes: number,
  focus: FocusArea,
): { exercises: LibraryExercise[]; removedIds: string[] } {
  const eligibleById = new Map(eligible.map((exercise) => [exercise.id, exercise]));
  const removedIds: string[] = [];
  const chosen: LibraryExercise[] = [];

  for (const id of new Set(selectedIds)) {
    const exercise = eligibleById.get(id);
    if (exercise) chosen.push(exercise);
    else removedIds.push(id);
  }

  const spare = () => eligible.filter((exercise) => !chosen.includes(exercise));
  const pickSpare = () => spare().find((exercise) => coversFocus(exercise, focus)) ?? spare()[0];

  for (let i = 0; i < removedIds.length; i += 1) {
    const replacement = pickSpare();
    if (replacement) chosen.push(replacement);
  }

  const hasFocus = chosen.some((exercise) => coversFocus(exercise, focus));
  if (!hasFocus) {
    const focused = spare().find((exercise) => coversFocus(exercise, focus));
    if (focused) chosen.unshift(focused);
  } else {
    chosen.sort((a, b) => Number(coversFocus(b, focus)) - Number(coversFocus(a, focus)));
  }

  const exercises: LibraryExercise[] = [];
  let total = 0;
  for (const exercise of chosen) {
    if (total + exercise.minutes <= maxMinutes) {
      exercises.push(exercise);
      total += exercise.minutes;
    }
  }
  return { exercises, removedIds };
}

export function toSessionItem(exercise: LibraryExercise, isAddition: boolean): SessionItem {
  return {
    key: `lib:${exercise.id}`,
    source: "library",
    isAddition,
    exerciseId: exercise.id,
    version: exercise.version,
    name: exercise.name,
    dose: exercise.dose,
    minutes: exercise.minutes,
    steps: exercise.steps,
    easier: exercise.easier,
    stopWhen: exercise.stop_when,
  };
}
