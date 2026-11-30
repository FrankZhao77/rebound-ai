import { DEFAULT_PAIN_LIMIT } from "@/lib/safety/pain";
import type { MovementTag } from "@/lib/safety/tags";
import type { PlanItem } from "./types";

// Plain words that code maps to tags itself, so an AI miss can't drop a restriction.
const RESTRICTION_KEYWORDS: { pattern: RegExp; tags: MovementTag[] }[] = [
  { pattern: /\boverhead\b|\babove (the |your |my )?(shoulder|head)\b|\braising? (the |your |my )?arms?\b/i, tags: ["overhead_arm", "shoulder_loading"] },
  { pattern: /\bshoulder\b.{0,30}\b(load|weight|press|push|lift)|\b(push[- ]?ups?|planks?)\b/i, tags: ["shoulder_loading", "wrist_loading"] },
  { pattern: /\bdeep (squat|knee|bend)|\bsquat|\bknee\b.{0,25}\b(bend|flex|90)|\bbend\w*\b.{0,25}\bknee/i, tags: ["deep_knee_bend", "knee_loading"] },
  { pattern: /\bkneel/i, tags: ["kneeling"] },
  { pattern: /\blung(e|es|ing)\b|\bstairs?\b/i, tags: ["knee_loading", "single_leg"] },
  { pattern: /\b(twist|rotat)\w*.{0,20}\b(spine|back|trunk|torso)\b|\b(spine|back|trunk|torso)\b.{0,20}\b(twist|rotat)\w*|\btwisting\b/i, tags: ["spine_rotation"] },
  { pattern: /\b(round|flex|bend)\w*\b.{0,25}\b(spine|back|forward)\b|\bforward (bend|fold)/i, tags: ["spine_flexion"] },
  { pattern: /\b(arch|extend|extension)\w*\b.{0,20}\b(spine|back)\b|\bback extension\b|\bbackward\b/i, tags: ["spine_extension"] },
  { pattern: /\bhip\b.{0,25}\b(90|flex|bend)|\bknee\b.{0,15}\b(to|toward) (the |your |my )?chest\b/i, tags: ["hip_deep_flexion"] },
  { pattern: /\bhip\b.{0,25}\b(rotat|cross|turn)|\bcross\w*\b.{0,15}\blegs?\b/i, tags: ["hip_rotation"] },
  { pattern: /\b(weight[- ]?bearing|bear\w* weight|weight on)\b|\bnon[- ]?weight/i, tags: ["weight_bearing_lower", "single_leg", "impact", "knee_loading", "ankle_loading"] },
  { pattern: /\bbalance\b|\bsingle[- ]leg\b|\bone leg\b/i, tags: ["single_leg"] },
  { pattern: /\b(run|running|jog|jogging|jump|jumping|hop|hopping|impact|plyometric)/i, tags: ["impact"] },
  { pattern: /\bwrist\b|\bhands and knees\b/i, tags: ["wrist_loading"] },
  { pattern: /\bankle\b|\bcalf\b|\bachilles\b/i, tags: ["ankle_loading"] },
  { pattern: /\bfloor\b|\bground\b/i, tags: ["floor_work"] },
  { pattern: /\b(lying|lie|laying) (flat )?on (your |my |the )?back\b|\bsupine\b/i, tags: ["lying_on_back"] },
];

export function tagsFromRestrictionText(text: string): MovementTag[] {
  const tags = new Set<MovementTag>();
  for (const rule of RESTRICTION_KEYWORDS) {
    if (rule.pattern.test(text)) rule.tags.forEach((tag) => tags.add(tag));
  }
  return [...tags];
}

export type PrescribedExercise = {
  key: string;
  name: string;
  dose: string | null;
  perWeek: number | null;
  perDay: number | null;
  sourceQuote: string;
};

export type Enforcement = {
  hasConfirmedPlan: boolean;
  blockedTags: MovementTag[];
  // A restriction code can't map to movements, or an unclear one, blocks everything the app would add.
  blockAllAdditions: boolean;
  painLimit: number;
  painLimitFromClinician: boolean;
  prescribed: PrescribedExercise[];
  // The latest date in the plan. Once it passes, the app asks the user to check with their clinician.
  planEndsOn: string | null;
};

export const NO_PLAN_ENFORCEMENT: Enforcement = {
  hasConfirmedPlan: false,
  blockedTags: [],
  blockAllAdditions: false,
  painLimit: DEFAULT_PAIN_LIMIT,
  painLimitFromClinician: false,
  prescribed: [],
  planEndsOn: null,
};

export function noPlanEnforcement(defaultPainLimit: number): Enforcement {
  return { ...NO_PLAN_ENFORCEMENT, painLimit: defaultPainLimit };
}

// Times per day. Plans saved before per_day existed stored "3 times daily" as 21 a week, so a
// weekly count above 7 that divides by 7 is read back as a daily one.
export function dailyFrequency(item: PlanItem): number | null {
  if (item.per_day !== null) return item.per_day;
  if (item.per_week !== null && item.per_week > 7 && item.per_week % 7 === 0) return item.per_week / 7;
  return null;
}

export function buildEnforcement(items: readonly PlanItem[], defaultPainLimit = DEFAULT_PAIN_LIMIT): Enforcement {
  const blockedTags = new Set<MovementTag>();
  let blockAllAdditions = false;
  const painLimits: number[] = [];
  const generalPerWeek: number[] = [];
  const generalPerDay: number[] = [];
  let unclearPainLimit = false;

  for (const item of items) {
    if (item.kind === "restriction") {
      const tags = new Set<MovementTag>([...item.blocked_tags, ...tagsFromRestrictionText(item.text)]);
      tags.forEach((tag) => blockedTags.add(tag));
      // An unclear restriction may rule out more than its tags say, so the app adds nothing.
      if (tags.size === 0 || item.unclear) blockAllAdditions = true;
    }
    if (item.kind === "pain_limit") {
      if (item.pain_limit !== null) painLimits.push(item.pain_limit);
      if (item.unclear || item.pain_limit === null) unclearPainLimit = true;
    }
    if (item.kind === "frequency" && item.per_week !== null) generalPerWeek.push(item.per_week);
    const perDay = dailyFrequency(item);
    if (item.kind === "frequency" && perDay !== null) generalPerDay.push(perDay);
  }

  // Unclear or conflicting items resolve to the more cautious reading.
  if (unclearPainLimit) painLimits.push(defaultPainLimit);
  const painLimit = painLimits.length > 0 ? Math.min(...painLimits) : defaultPainLimit;
  const dates = items.filter((item) => item.kind === "date" && item.date).map((item) => item.date as string).sort();
  const fallbackPerWeek = generalPerWeek.length > 0 ? Math.min(...generalPerWeek) : null;
  const fallbackPerDay = generalPerDay.length > 0 ? Math.min(...generalPerDay) : null;

  return {
    hasConfirmedPlan: true,
    blockedTags: [...blockedTags],
    blockAllAdditions,
    painLimit,
    painLimitFromClinician: painLimits.length > 0 && !unclearPainLimit,
    prescribed: items
      .filter((item) => item.kind === "prescribed_exercise")
      .map((item) => ({
        key: `rx:${item.id}`,
        name: item.text,
        dose: item.dose,
        perWeek: item.per_week ?? fallbackPerWeek,
        perDay: dailyFrequency(item) ?? fallbackPerDay,
        sourceQuote: item.source_quote,
      })),
    planEndsOn: dates.at(-1) ?? null,
  };
}

function normalize(text: string): string {
  return text.toLowerCase().replace(/\s+/g, " ").trim();
}

// An extracted item only counts as sourced if its quote really appears in what the user pasted.
export function quoteAppearsInSource(quote: string, source: string): boolean {
  const normalized = normalize(quote);
  return normalized.length > 0 && normalize(source).includes(normalized);
}
