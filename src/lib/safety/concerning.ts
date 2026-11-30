// Intake conditions that need a clinician's clearance before any session is generated.
export const CONCERNING_CONDITIONS = [
  { id: "heart", label: "A heart condition, or chest pain when active" },
  { id: "dizziness", label: "Fainting or dizzy spells" },
  { id: "blood_pressure", label: "High blood pressure that isn't under control" },
  { id: "recent_surgery", label: "Surgery in the past 12 weeks" },
  { id: "recent_fracture", label: "A broken bone in the past 12 weeks" },
  { id: "pregnancy", label: "Pregnant or gave birth in the past 12 weeks" },
  { id: "blood_clot", label: "A blood clot, now or recently" },
  { id: "unexplained", label: "Unexplained weight loss, fever or night pain" },
  { id: "diabetes", label: "Diabetes with low blood sugar episodes or foot wounds" },
  { id: "other_told", label: "A clinician told you to limit exercise" },
] as const;

const CONCERNING_IDS = new Set<string>(CONCERNING_CONDITIONS.map((condition) => condition.id));

const HISTORY_PATTERNS = [
  /\bheart (condition|disease|failure|attack|problem)\b|\bstroke\b|\bpacemaker\b|\bangina\b/i,
  /\b(faint|fainting|dizzy spells?|blackouts?)\b/i,
  /\bblood clot\b|\bdvt\b|\bpulmonary embolism\b/i,
  /\bcancer\b|\bchemo(therapy)?\b|\bosteoporosis\b/i,
  /\bpregnan(t|cy)\b/i,
  /\bbroken bone\b|\bfracture\b|\bsurgery\b|\boperation\b/i,
];

export function isConcerningCondition(id: string): boolean {
  return CONCERNING_IDS.has(id);
}

export function historyLooksConcerning(history: string): boolean {
  return HISTORY_PATTERNS.some((pattern) => pattern.test(history));
}

// Conditions users add on their profile count too (KAN-46).
export function needsClearance(concerning: readonly string[], history: string, otherConditions: readonly string[] = []): boolean {
  return concerning.length > 0 || historyLooksConcerning(history) || otherConditions.some(historyLooksConcerning);
}

export const EATING_DISORDER = { id: "eating_disorder", label: "An eating disorder, now or in the past" } as const;

export function conditionEffect(kind: string | null, name: string, note: string | null): string | null {
  if (kind === EATING_DISORDER.id) return "Keeps calorie tracking turned off.";
  if ((kind && isConcerningCondition(kind)) || historyLooksConcerning(`${name} ${note ?? ""}`)) {
    return "While current, sessions need a clinician's clearance first.";
  }
  return null;
}

export function conditionLabel(kind: string): string | null {
  if (kind === EATING_DISORDER.id) return EATING_DISORDER.label;
  return CONCERNING_CONDITIONS.find((condition) => condition.id === kind)?.label ?? null;
}
