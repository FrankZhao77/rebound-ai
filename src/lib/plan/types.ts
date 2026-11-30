import { z } from "zod";
import { MOVEMENT_TAG_IDS } from "@/lib/safety/tags";

export const PLAN_ITEM_KINDS = ["restriction", "prescribed_exercise", "frequency", "pain_limit", "date"] as const;

export const PLAN_KIND_LABELS: Record<(typeof PLAN_ITEM_KINDS)[number], string> = {
  restriction: "Restriction",
  prescribed_exercise: "Prescribed exercise",
  frequency: "Frequency",
  pain_limit: "Pain limit",
  date: "Date",
};

export const planItemSchema = z.object({
  id: z.string().min(1),
  kind: z.enum(PLAN_ITEM_KINDS),
  text: z.string().trim().min(1).max(500),
  source_quote: z.string().max(1000),
  unclear: z.boolean(),
  blocked_tags: z.array(z.enum(MOVEMENT_TAG_IDS)),
  per_week: z.number().int().min(1).max(70).nullable(),
  // Times per day, for plans like "3 times daily" (KAN-49). Older plans don't have this field.
  per_day: z.number().int().min(1).max(10).nullable().default(null),
  pain_limit: z.number().min(0).max(10).nullable(),
  dose: z.string().max(200).nullable(),
  // For date items: the calendar date, if the text gives one. Older plans don't have this field.
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().default(null),
});

export type PlanItem = z.infer<typeof planItemSchema>;

export const planItemsSchema = z.array(planItemSchema).max(60);
