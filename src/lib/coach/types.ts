export type LibraryExercise = {
  id: string;
  version: number;
  name: string;
  category: string;
  body_areas: string[];
  movement_tags: string[];
  equipment: string[];
  minutes: number;
  dose: string;
  steps: string[];
  easier: string;
  stop_when: string;
  low_intensity: boolean;
  level: number;
};

export type SessionItem =
  | {
      key: string;
      source: "library";
      // True when a rehab user's plan didn't prescribe it, so it must be labeled as an addition.
      isAddition: boolean;
      exerciseId: string;
      version: number;
      name: string;
      dose: string;
      minutes: number;
      steps: string[];
      easier: string;
      stopWhen: string;
    }
  | {
      key: string;
      source: "prescribed";
      name: string;
      dose: string | null;
      perWeek: number | null;
      // Missing on sessions saved before daily limits existed.
      perDay?: number | null;
      sourceQuote: string;
    };

export const FOCUS_AREAS = [
  "hips",
  "glutes",
  "low back",
  "upper back",
  "shoulders",
  "legs",
  "knees",
  "calves",
  "ankles",
  "core",
  "neck",
  "full body",
] as const;

export type FocusArea = (typeof FOCUS_AREAS)[number];

export type AiSelection = {
  minutes_available: number | null;
  pain_score: number | null;
  focus_area: FocusArea;
  urgent_concern: boolean;
  out_of_scope: boolean;
  exercise_ids: string[];
};

export type CheckinOutcome =
  | { kind: "urgent"; codes: string[] }
  | { kind: "out_of_scope"; codes: string[] }
  | { kind: "needs_clearance" }
  | { kind: "needs_intake" }
  | { kind: "needs_plan" }
  | { kind: "needs_followup"; missing: ("minutes" | "pain")[] }
  | { kind: "all_hidden" }
  | { kind: "library_empty" }
  | { kind: "pain_flag"; score: number; limit: number; fromClinician: boolean }
  | { kind: "no_compliant_session" }
  | { kind: "plan_met"; metNames: string[] }
  | { kind: "ai_failed"; reason: string }
  | {
      kind: "session";
      source: "coach" | "fallback" | "repeat" | "routine";
      reason: string;
      level: number;
      focus: FocusArea;
      minutes: number;
      painScore: number | null;
      items: SessionItem[];
      removedIds: string[];
      metNames: string[];
    };
