"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { aiFailureMessage, AiFailure, callForUser } from "@/lib/ai/client";
import { EXTRACTION_INSTRUCTIONS, extractionSchema } from "@/lib/ai/prompts";
import { requireUser } from "@/lib/data/context";
import { logError } from "@/lib/log";
import { toDraftItems } from "@/lib/plan/extract";
import { planItemsSchema } from "@/lib/plan/types";

export type PlanFormState = { error?: string } | null;

export async function extractPlan(_: PlanFormState, formData: FormData): Promise<PlanFormState> {
  const source = String(formData.get("source") ?? "").trim();
  if (source.length < 10) return { error: "Paste your clinician's instructions first." };
  if (source.length > 10_000) return { error: "That's too long. Paste only the instructions, under 10,000 characters." };

  const { supabase, userId } = await requireUser();

  let extraction;
  try {
    extraction = await callForUser(userId, {
      kind: "extract_plan",
      instructions: EXTRACTION_INSTRUCTIONS,
      input: JSON.stringify({ pasted_text: source }),
      schema: extractionSchema,
      schemaName: "plan_extraction",
      maxOutputTokens: 4000,
    });
  } catch (error) {
    return { error: aiFailureMessage(error instanceof AiFailure ? error.reason : "unavailable") };
  }

  if (!extraction.is_clinical_instructions || extraction.items.length === 0) {
    return { error: "This doesn't look like instructions from a clinician, so no plan was created. Check what you pasted and try again." };
  }

  const items = toDraftItems(extraction, source, () => crypto.randomUUID());
  const { data, error } = await supabase
    .from("clinician_plans")
    .insert({ user_id: userId, source_text: source, items, status: "draft" })
    .select("id")
    .single();
  if (error || !data) {
    logError("plan.save_failed", error);
    return { error: "We couldn't save this. Please try again." };
  }
  redirect(`/plan/${data.id}`);
}

export async function confirmPlan(_: PlanFormState, formData: FormData): Promise<PlanFormState> {
  const planId = String(formData.get("plan_id") ?? "");
  let raw: unknown;
  try {
    raw = JSON.parse(String(formData.get("items") ?? "[]"));
  } catch {
    return { error: "We couldn't read your changes. Please try again." };
  }
  const items = planItemsSchema.safeParse(raw);
  if (!items.success) return { error: "Every item needs text, and pain limits must be from 0 to 10." };

  const { supabase } = await requireUser();
  const { error } = await supabase.rpc("confirm_plan", { p_plan_id: planId, p_items: items.data });
  if (error) {
    logError("plan.confirm_failed", error);
    return { error: "We couldn't confirm this plan. Please try again." };
  }
  revalidatePath("/", "layout");
  redirect("/today");
}
