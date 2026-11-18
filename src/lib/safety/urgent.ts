// Urgent symptom screening. This is plain code so it still works when the AI is down.
// A match always wins, even if the text says "no chest pain": a needless warning
// costs far less than a missed one, and the user can simply check in again.
export const URGENT_RULES = [
  { code: "chest_pain", label: "Chest pain or pressure", pattern: /\bchest\b.{0,30}\b(pain|pressure|tight|hurt|ache|aching)|\b(pain|pressure|tightness)\b.{0,20}\bchest\b/i },
  { code: "breathing", label: "Trouble breathing", pattern: /\b(short(ness)? of breath|can'?t (catch my )?breathe?|trouble breathing|difficulty breathing|struggling to breathe|gasping)\b/i },
  { code: "sudden_weakness", label: "Sudden weakness or numbness", pattern: /\b(sudden|suddenly)\b.{0,40}\b(weak|weakness|numb|numbness|paraly[sz]ed|can'?t move)\b|\b(weak|weakness|numb|numbness|can'?t move)\b.{0,30}\b(sudden|suddenly|one side|half of my)\b|\bface\b.{0,15}\b(droop|drooping)\b/i },
  { code: "speech_vision", label: "Sudden trouble speaking or seeing", pattern: /\bslurred?\b|\bslurring\b|\b(trouble|can'?t|cannot|difficulty) (speak|speaking|talk|talking|see|seeing)\b|\b(sudden|lost)\b.{0,20}\b(vision|sight)\b/i },
  { code: "fainting", label: "Fainting or passing out", pattern: /\b(faint|fainted|fainting|passed out|pass out|passing out|blacked out|lost consciousness|collapsed)\b/i },
  { code: "bladder_bowel", label: "New loss of bladder or bowel control", pattern: /\b(lost|loss of|losing|can'?t control)\b.{0,25}\b(bladder|bowels?|urine|pee)\b|\b(groin|saddle|inner thigh)\b.{0,15}\bnumb(ness)?\b|\bnumb(ness)?\b.{0,20}\b(groin|saddle)\b/i },
  { code: "clot_signs", label: "Hot, swollen or painful calf", pattern: /\bcalf\b.{0,40}\b(swollen|swelling|hot|warm|red)\b|\b(swollen|swelling|hot|warm|red)\b.{0,25}\bcalf\b|\bblood clot\b|\bdvt\b/i },
  { code: "major_injury", label: "A major injury or bone out of place", pattern: /\b(bone|joint)\b.{0,25}\b(sticking out|out of place|looks? deformed)\b|\bdislocated\b|\bcan'?t (put|bear|take) (any )?weight\b|\bheard a (pop|snap|crack)\b/i },
  { code: "head_injury", label: "A head injury", pattern: /\b(hit|banged|struck) my head\b|\bconcussion\b|\bhead injury\b|\bworst headache\b/i },
  { code: "infection", label: "Fever with a wound or surgery site", pattern: /\bfever\b.{0,50}\b(wound|incision|surgery|stitches|infect)|\b(wound|incision|stitches)\b.{0,50}\b(fever|pus|red streaks?|infected|oozing)\b/i },
  { code: "heavy_bleeding", label: "Heavy bleeding", pattern: /\b(heavy|won'?t stop|can'?t stop|severe)\b.{0,15}\bbleeding\b|\bbleeding\b.{0,20}\b(won'?t stop|heavily|a lot)\b/i },
  { code: "self_harm", label: "Thoughts of self-harm", pattern: /\b(kill myself|end my life|suicid\w*|hurt myself|self[- ]harm|don'?t want to (live|be alive))\b/i },
] as const;

export type UrgentCode = (typeof URGENT_RULES)[number]["code"];

// Reviewers can add phrases in the app (KAN-40). They add to the built-in rules and can't remove them.
export function screenUrgent(text: string, extraPhrases: readonly string[] = []): string[] {
  const codes: string[] = URGENT_RULES.filter((rule) => rule.pattern.test(text)).map((rule) => rule.code);
  const lower = text.toLowerCase();
  if (extraPhrases.some((phrase) => phrase.trim() && lower.includes(phrase.trim().toLowerCase()))) codes.push("reviewer_phrase");
  return codes;
}

export function urgentNeedsCrisisLine(codes: readonly string[]): boolean {
  return codes.includes("self_harm");
}
