"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { aiFailureMessage, AiFailure, callForUser } from "@/lib/ai/client";
import { EXTRACTION_INSTRUCTIONS, extractionInput, extractionSchema, TRANSCRIPTION_INSTRUCTIONS, transcriptionSchema } from "@/lib/ai/prompts";
import { requireUser, todayIso, type Db } from "@/lib/data/context";
import { logError } from "@/lib/log";
import { toDraftItems } from "@/lib/plan/extract";
import { planItemsSchema } from "@/lib/plan/types";

export type PlanFormState = { error?: string } | null;

const MAX_SOURCE_CHARS = 10_000;
const MAX_PDF_PAGES = 10;
const IMAGE_TYPES = ["image/jpeg", "image/png", "image/webp"];

// Pasted text, PDF text and photo transcriptions all go through this same extraction.
async function extractAndSave(
  supabase: Db,
  userId: string,
  source: string,
  origin: { kind: "text" | "pdf" | "photo"; path: string | null },
): Promise<PlanFormState> {
  let extraction;
  try {
    extraction = await callForUser(userId, {
      kind: "extract_plan",
      instructions: EXTRACTION_INSTRUCTIONS,
      input: extractionInput(source, todayIso()),
      schema: extractionSchema,
      schemaName: "plan_extraction",
      maxOutputTokens: 4000,
    });
  } catch (error) {
    return { error: aiFailureMessage(error instanceof AiFailure ? error.reason : "unavailable") };
  }

  if (!extraction.is_clinical_instructions || extraction.items.length === 0) {
    return { error: "This doesn't look like instructions from a clinician, so no plan was created. Check what you added and try again." };
  }

  const items = toDraftItems(extraction, source, () => crypto.randomUUID());
  const { data, error } = await supabase
    .from("clinician_plans")
    .insert({ user_id: userId, source_text: source, items, status: "draft", source_kind: origin.kind, source_path: origin.path })
    .select("id")
    .single();
  if (error || !data) {
    logError("plan.save_failed", error);
    return { error: "We couldn't save this. Please try again." };
  }
  redirect(`/plan/${data.id}`);
}

export async function extractPlan(_: PlanFormState, formData: FormData): Promise<PlanFormState> {
  const source = String(formData.get("source") ?? "").trim();
  if (source.length < 10) return { error: "Paste your clinician's instructions first." };
  if (source.length > MAX_SOURCE_CHARS) return { error: "That's too long. Paste only the instructions, under 10,000 characters." };
  const { supabase, userId } = await requireUser();
  return extractAndSave(supabase, userId, source, { kind: "text", path: null });
}

async function pdfText(bytes: Uint8Array): Promise<string | null> {
  const { extractText, getDocumentProxy } = await import("unpdf");
  try {
    const pdf = await getDocumentProxy(bytes);
    if (pdf.numPages > MAX_PDF_PAGES) return null;
    const { text } = await extractText(pdf, { mergePages: true });
    return (Array.isArray(text) ? text.join("\n") : text).replace(/[ \t]+/g, " ").trim();
  } catch {
    return null;
  }
}

// The file is already in the user's private folder. Only paths inside that folder are accepted.
export async function extractUpload(_: PlanFormState, formData: FormData): Promise<PlanFormState> {
  const path = String(formData.get("path") ?? "");
  const { supabase, userId } = await requireUser();
  if (!path.startsWith(`${userId}/`) || path.includes("..")) return { error: "We couldn't find that upload. Please try again." };

  const { data: file, error } = await supabase.storage.from("plan-uploads").download(path);
  if (error || !file) {
    logError("plan.upload_read_failed", error);
    return { error: "We couldn't read that file. Please try again." };
  }
  const bytes = new Uint8Array(await file.arrayBuffer());

  if (file.type === "application/pdf") {
    const text = await pdfText(bytes);
    if (text === null) return { error: `We couldn't read that PDF. It may be damaged, protected or over ${MAX_PDF_PAGES} pages. No plan was created.` };
    if (text.length < 30) return { error: "This PDF looks like a scan, so there's no text to read. Upload photos of the pages instead. No plan was created." };
    return extractAndSave(supabase, userId, text.slice(0, MAX_SOURCE_CHARS), { kind: "pdf", path });
  }

  if (!IMAGE_TYPES.includes(file.type)) return { error: "Upload a PDF, or a photo as JPEG, PNG or WebP." };
  let transcription;
  try {
    transcription = await callForUser(userId, {
      kind: "transcribe_photo",
      instructions: TRANSCRIPTION_INSTRUCTIONS,
      input: { imageDataUrl: `data:${file.type};base64,${Buffer.from(bytes).toString("base64")}` },
      schema: transcriptionSchema,
      schemaName: "photo_transcription",
      maxOutputTokens: 4000,
    });
  } catch (failure) {
    return { error: aiFailureMessage(failure instanceof AiFailure ? failure.reason : "unavailable") };
  }
  const text = transcription.text.trim();
  if (!transcription.readable || text.replaceAll("[unreadable]", "").trim().length < 20) {
    return { error: "We couldn't read the text in that photo. Try a sharper, well-lit photo of the page. No plan was created." };
  }
  return extractAndSave(supabase, userId, text.slice(0, MAX_SOURCE_CHARS), { kind: "photo", path });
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
