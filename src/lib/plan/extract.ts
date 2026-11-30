import type { z } from "zod";
import type { extractionSchema } from "@/lib/ai/prompts";
import { quoteAppearsInSource, tagsFromRestrictionText } from "./enforcement";
import type { PlanItem } from "./types";

// Turns the AI's answer into draft items. A quote that isn't in the pasted text
// makes the item unclear, and code adds any restriction tags the AI missed.
export function toDraftItems(
  extraction: z.infer<typeof extractionSchema>,
  source: string,
  makeId: () => string,
): PlanItem[] {
  return extraction.items.map((item) => {
    const quoted = quoteAppearsInSource(item.source_quote, source);
    const blocked = item.kind === "restriction"
      ? [...new Set([...item.blocked_tags, ...tagsFromRestrictionText(`${item.text} ${item.source_quote}`)])]
      : [];
    return {
      id: makeId(),
      kind: item.kind,
      text: item.text.trim().slice(0, 500),
      source_quote: quoted ? item.source_quote : "",
      unclear: item.unclear || !quoted,
      blocked_tags: blocked,
      per_week: item.per_week !== null && item.per_week >= 1 && item.per_week <= 70 ? item.per_week : null,
      per_day: item.per_day !== null && item.per_day >= 1 && item.per_day <= 10 ? item.per_day : null,
      pain_limit: item.pain_limit !== null && item.pain_limit >= 0 && item.pain_limit <= 10 ? item.pain_limit : null,
      dose: item.dose ? item.dose.slice(0, 200) : null,
      date: item.kind === "date" && item.date && /^\d{4}-\d{2}-\d{2}$/.test(item.date) && !Number.isNaN(Date.parse(item.date)) ? item.date : null,
    };
  });
}
