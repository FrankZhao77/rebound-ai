import "server-only";
import OpenAI from "openai";
import { zodTextFormat } from "openai/helpers/zod";
import type { ZodType } from "zod";
import { logError, logEvent } from "@/lib/log";
import { createAdminClient } from "@/lib/supabase/admin";

const USD_PER_INPUT_TOKEN = 0.1 / 1_000_000;
const USD_PER_OUTPUT_TOKEN = 0.5 / 1_000_000;
const RESERVED_ESTIMATE_USD = 0.005;
// No per-user daily limit. The overall monthly cap below still limits spending.
const DAILY_CALLS_PER_USER = null;
const TIMEOUT_MS = 30_000;

export type AiFailureReason = "timeout" | "unavailable" | "refused" | "invalid" | "user_limit" | "budget_cap";

export class AiFailure extends Error {
  constructor(readonly reason: AiFailureReason) {
    super(reason);
    this.name = "AiFailure";
  }
}

export type StructuredRequest<T> = {
  kind: string;
  instructions: string;
  // User content goes here as data and never into the instructions. A photo comes as an image part.
  input: string | { imageDataUrl: string };
  schema: ZodType<T>;
  schemaName: string;
  maxOutputTokens: number;
  effort?: "none" | "low";
};

// Calls the model directly, with no usage limits. Use callForUser in the app.
export async function callModel<T>(request: StructuredRequest<T>) {
  const client = new OpenAI({ timeout: TIMEOUT_MS, maxRetries: 1 });
  let response;
  try {
    response = await client.responses.parse({
      model: process.env.OPENAI_MODEL ?? "gpt-6-luna",
      instructions: request.instructions,
      input: typeof request.input === "string"
        ? request.input
        : [{ role: "user", content: [{ type: "input_image", image_url: request.input.imageDataUrl, detail: "high" }] }],
      store: false,
      reasoning: { effort: request.effort ?? "low" },
      max_output_tokens: request.maxOutputTokens,
      text: { format: zodTextFormat(request.schema as never, request.schemaName) },
    });
  } catch (error) {
    logError(`ai.${request.kind}.failed`, error);
    if (error instanceof OpenAI.APIConnectionTimeoutError) throw new AiFailure("timeout");
    throw new AiFailure("unavailable");
  }

  const usage = {
    inputTokens: response.usage?.input_tokens ?? 0,
    outputTokens: response.usage?.output_tokens ?? 0,
  };
  const refused = response.output.some(
    (item) => item.type === "message" && item.content.some((part) => part.type === "refusal"),
  );
  if (refused) throw new AiFailure("refused");
  if (response.status === "incomplete" || response.output_parsed === null) throw new AiFailure("invalid");

  const checked = request.schema.safeParse(response.output_parsed);
  if (!checked.success) throw new AiFailure("invalid");
  return { data: checked.data, usage };
}

export async function callForUser<T>(userId: string, request: StructuredRequest<T>): Promise<T> {
  const admin = createAdminClient();
  const cap = Number(process.env.AI_MONTHLY_CAP_USD ?? "8");
  const { data, error } = await admin
    .rpc("reserve_ai_call", {
      p_user: userId,
      p_kind: request.kind,
      p_daily_limit: DAILY_CALLS_PER_USER,
      p_monthly_cap: cap,
      p_estimate: RESERVED_ESTIMATE_USD,
    })
    .single<{ result: string; call_id: string | null }>();

  // If limits can't be checked, spending stays blocked.
  if (error || !data) {
    logError(`ai.${request.kind}.reserve_failed`, error);
    throw new AiFailure("unavailable");
  }
  if (data.result !== "ok" || !data.call_id) {
    logEvent("ai.limit_reached", { kind: request.kind, limit: data.result });
    throw new AiFailure(data.result === "user_limit" ? "user_limit" : "budget_cap");
  }

  let result;
  try {
    result = await callModel(request);
  } catch (error) {
    // The dashboard counts failed calls (KAN-43). The reserved estimate stays as their cost.
    await admin.from("ai_calls").update({ status: "error" }).eq("id", data.call_id);
    throw error;
  }
  const cost = result.usage.inputTokens * USD_PER_INPUT_TOKEN + result.usage.outputTokens * USD_PER_OUTPUT_TOKEN;
  await admin
    .from("ai_calls")
    .update({ input_tokens: result.usage.inputTokens, output_tokens: result.usage.outputTokens, cost_usd: cost, status: "ok" })
    .eq("id", data.call_id);
  return result.data;
}

export function aiFailureMessage(reason: string): string {
  switch (reason) {
    case "user_limit":
      return "You've reached today's limit for this test version. Please try again tomorrow.";
    case "budget_cap":
      return "This test version has reached its AI budget for the month, so this feature is paused.";
    case "timeout":
      return "The coach took too long to respond, so nothing was generated. Please try again in a minute.";
    case "refused":
      return "The coach couldn't answer that, so nothing was generated. Try rewording it.";
    default:
      return "The coach isn't available right now, so nothing was generated. Please try again soon.";
  }
}
