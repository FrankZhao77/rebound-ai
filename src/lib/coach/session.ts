import type { MovementTag } from "@/lib/safety/tags";
import type { QuickInputs } from "./checkin";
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
  maxLevel: number;
  gentleOnly: boolean;
  // Exercises the user chose to hide (KAN-51). Hiding only ever removes options.
  hidden?: ReadonlySet<string>;
};

// Why an exercise can't be used today, in a few words, or null if it can.
export function ineligibleReason(exercise: LibraryExercise, rules: CandidateRules): string | null {
  if (rules.blockAllAdditions) return "your clinician's plan doesn't allow additions";
  if (violatesRestrictions(exercise, rules.blockedTags)) return "your restrictions rule it out";
  if (!exercise.equipment.every((item) => rules.equipment.includes(item))) return "it needs equipment you don't have";
  if (rules.rehab && (!exercise.low_intensity || exercise.category === "strength")) return "rehab sessions only add gentle exercises";
  if (exercise.level > rules.maxLevel) return "it's above today's level";
  if (rules.gentleOnly && !exercise.low_intensity) return "today is a gentle day";
  return null;
}

// Everything the AI is allowed to choose from. Rehab users only get gentle additions, so the
// app can't raise load beyond what their clinician prescribed.
export function eligibleExercises(library: readonly LibraryExercise[], rules: CandidateRules): LibraryExercise[] {
  return library.filter((exercise) => ineligibleReason(exercise, rules) === null && !rules.hidden?.has(exercise.id));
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
  // On a very short day, still offer the shortest exercise that fits.
  if (exercises.length === 0) {
    const shortest = [...eligible].sort((a, b) => a.minutes - b.minutes)[0];
    if (shortest && shortest.minutes <= maxMinutes) exercises.push(shortest);
  }
  return { exercises, removedIds };
}

// Alternatives for a swap (KAN-15): same purpose, all of today's rules, not already in the session.
export function swapOptions(
  original: { exerciseId: string; minutes: number },
  library: readonly LibraryExercise[],
  eligible: readonly LibraryExercise[],
  inSession: readonly string[],
): LibraryExercise[] {
  const source = library.find((exercise) => exercise.id === original.exerciseId);
  if (!source) return [];
  const overlap = (exercise: LibraryExercise) => exercise.body_areas.filter((area) => source.body_areas.includes(area)).length;
  return eligible
    .filter((exercise) => exercise.id !== source.id && !inSession.includes(exercise.id))
    .filter((exercise) => exercise.category === source.category || (source.category !== "strength" && exercise.category !== "strength"))
    .filter((exercise) => overlap(exercise) > 0 && exercise.minutes <= original.minutes + 1)
    .sort((a, b) => overlap(b) - overlap(a))
    .slice(0, 3);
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

// A short reason for the session, written by code from what it used (KAN-38), never by the AI.
export function sessionReason(args: {
  focus: FocusArea;
  minutes: number;
  quick: QuickInputs;
  level: number;
  restricted: boolean;
  rehab: boolean;
  // A full sentence naming the routine used instead of the AI, if any.
  routineLabel: string | null;
}): string {
  const parts: string[] = [];
  if (args.routineLabel) parts.push(args.routineLabel);
  else parts.push(args.focus === "full body" ? `A full-body mix to fit your ${args.minutes} minutes.` : `Focused on your ${args.focus} to fit your ${args.minutes} minutes.`);
  if (args.rehab) parts.push("Your clinician's exercises come first, and the app only adds gentle extras.");
  if (args.quick.keepEasy) parts.push("Kept easy, as you asked.");
  else if (args.quick.energy === "low") parts.push("Kept gentle because your energy is low.");
  else if (args.quick.soreness === "high") parts.push("Kept gentle because you're very sore.");
  else if (args.quick.soreness === "moderate") parts.push("Eased off a little because you're sore.");
  if (args.restricted) parts.push("Leaves out movements your clinician ruled out.");
  if (!args.rehab) parts.push(`Uses exercises up to level ${args.level} of 3.`);
  return parts.join(" ");
}
