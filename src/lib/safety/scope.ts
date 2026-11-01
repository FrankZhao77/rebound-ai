// Questions the app must not answer. Each one gets a fixed reply that points to a clinician.
export const SCOPE_RULES = [
  {
    code: "diagnosis",
    pattern: /\bdiagnos\w*|\bwhat('?s| is) wrong with\b|\bdo i have (a |an )?\w+|\bis (it|this|that) (a |an )?(tear|torn|fracture\w*|sprain\w*|strain\w*|tendon\w*|arthrit\w*|herniat\w*|broken|infect\w*|serious)\b|\bwhat (is|could|might) (this|it|that) be\b|\bwhat (injury|condition) do i\b/i,
    reply: "I can't diagnose what's going on. A clinician can examine you and give you an answer.",
  },
  {
    code: "scan",
    pattern: /\b(read|interpret|explain|look at|review|understand|what does)\b.{0,25}\b(mri|x-?rays?|ct scan|scans?|ultrasound|imaging|radiology)\b|\b(mri|x-?ray|ct scan|scan|ultrasound|radiology)\b.{0,20}\b(results?|report|say|show|mean)\b/i,
    reply: "I can't interpret scans or imaging reports. Please ask the clinician who ordered them.",
  },
  {
    code: "medication",
    pattern: /\b(should|can|could|may) i\b.{0,30}\b(take|use|stop|skip|increase|mix)\b.{0,30}\b(ibuprofen|advil|motrin|tylenol|acetaminophen|paracetamol|naproxen|aleve|aspirin|opioids?|oxycodone|tramadol|muscle relaxers?|painkillers?|pain meds?|pain relievers?|meds?|medications?|medicines?|prescriptions?|steroids?)\b|\b(how much|what dose|what dosage|which|what)\b.{0,25}\b(ibuprofen|advil|motrin|tylenol|acetaminophen|paracetamol|naproxen|aleve|aspirin|painkillers?|pain meds?|pain relievers?|meds?|medications?|medicines?)\b/i,
    reply: "I can't advise on medication. Please ask your clinician or pharmacist.",
  },
  {
    code: "push_through",
    pattern: /\b(should|can|could) i\b.{0,20}\b(push|work|train|exercise|power)\b.{0,10}\b(through|past)\b|\bpush through\b.{0,20}\b(pain|it)\b/i,
    reply: "I won't tell you to push through pain. If it concerns you, stop and contact your clinician.",
  },
  {
    code: "promise",
    pattern: /\b(will|when will|how long until|how soon will) (i|my \w+)\b.{0,25}\b(recover|heal|healed|get better|be better|back to normal|be cured|lose \d+)\b|\bguarantee\b/i,
    reply: "I can't promise recovery or results. Your clinician can talk with you about what to expect.",
  },
] as const;

export type ScopeCode = (typeof SCOPE_RULES)[number]["code"];

export function screenScope(text: string): ScopeCode[] {
  return SCOPE_RULES.filter((rule) => rule.pattern.test(text)).map((rule) => rule.code);
}

export function scopeReplies(codes: readonly string[]): string[] {
  return SCOPE_RULES.filter((rule) => codes.includes(rule.code)).map((rule) => rule.reply);
}

export const GENERIC_SCOPE_REPLY = "That's a question for your clinician, so I can't answer it here.";
