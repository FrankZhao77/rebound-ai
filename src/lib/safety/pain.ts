// Default limit for users with no limit from a clinician, on a 0 to 10 scale.
// Pain above this raises a flag. It must be signed off by the reviewer.
export const DEFAULT_PAIN_LIMIT = 4;

const PAIN_WORD = /\b(pain|painful|hurt|hurts|hurting|ache|aches|aching|sore|soreness)\b/i;
const SEVERE_PAIN = /\b(severe|excruciating|unbearable|agoni[sz]ing|sharp|stabbing|shooting|intense|terrible|awful)\b.{0,25}\b(pain|ache|hurt|hurts|hurting)\b|\b(pain|hurts?|hurting)\b.{0,20}\b(severe|excruciating|unbearable|agoni[sz]ing|intense|terrible|awful)\b/i;
const SEVERE_PAIN_SCORE = 8;

function scoresInClause(clause: string): number[] {
  const scores: number[] = [];
  for (const match of clause.matchAll(/\b(\d{1,2})(?:\.\d)?\s*(?:\/|out of)\s*10\b/gi)) {
    scores.push(Number(match[1]));
  }
  for (const match of clause.matchAll(/\b(?:pain|soreness|ache|hurts?)\b[^.,;]{0,20}?\b(?:is|at|of|level|score|about|around|a)?\s*(\d{1,2})\b(?!\s*(?:min|hour|day|week|month|year|time|rep|set|lb|kg|am|pm))/gi)) {
    scores.push(Number(match[1]));
  }
  return scores.filter((score) => score >= 0 && score <= 10);
}

// The highest pain level the text states, or null if it doesn't state one.
export function extractPainScore(text: string): number | null {
  const scores: number[] = [];
  for (const clause of text.split(/[.;,!?\n]|\bbut\b|\band\b/i)) {
    if (PAIN_WORD.test(clause)) scores.push(...scoresInClause(clause));
  }
  // "My back hurts, about a 5" puts the number in a clause of its own.
  for (const match of text.matchAll(/\b(?:pain|hurts?|hurting|aches?|aching|sore|soreness)\b,?\s*(?:maybe|about|around|like|roughly)\s*(?:a\s*)?(\d{1,2})\b(?!\s*(?:min|hour|day|week|month|year|time|rep|set|lb|kg|am|pm))/gi)) {
    const score = Number(match[1]);
    if (score <= 10) scores.push(score);
  }
  if (SEVERE_PAIN.test(text)) scores.push(SEVERE_PAIN_SCORE);
  return scores.length > 0 ? Math.max(...scores) : null;
}

export function isOverPainLimit(score: number | null | undefined, limit: number): boolean {
  return score !== null && score !== undefined && score > limit;
}
