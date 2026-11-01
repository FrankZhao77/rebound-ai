import { redirect } from "next/navigation";
import { buildEnforcement, NO_PLAN_ENFORCEMENT, type Enforcement } from "@/lib/plan/enforcement";
import { planItemsSchema } from "@/lib/plan/types";
import { DEFAULT_PAIN_LIMIT } from "@/lib/safety/pain";
import { createClient } from "@/lib/supabase/server";

export type Db = Awaited<ReturnType<typeof createClient>>;

export async function requireUser() {
  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  const userId = data?.claims?.sub;
  if (!userId) redirect("/login");
  return { supabase, userId };
}

export async function getProfile(supabase: Db, userId: string) {
  const { data } = await supabase
    .from("profiles")
    .select("tracks, notice_accepted_at")
    .eq("id", userId)
    .maybeSingle();
  return { tracks: (data?.tracks ?? []) as string[], noticeAcceptedAt: (data?.notice_accepted_at ?? null) as string | null };
}

export async function isReviewer(supabase: Db): Promise<boolean> {
  const { data } = await supabase.rpc("is_reviewer");
  return data === true;
}

export async function getReviewerNames(supabase: Db): Promise<string[]> {
  const { data } = await supabase.rpc("reviewer_names");
  return (data ?? []) as string[];
}

// A saved plan that no longer reads correctly fails closed: nothing the app adds is allowed.
export async function getEnforcement(supabase: Db, userId: string): Promise<Enforcement> {
  const { data } = await supabase
    .from("clinician_plans")
    .select("items")
    .eq("user_id", userId)
    .eq("status", "confirmed")
    .maybeSingle();
  if (!data) return NO_PLAN_ENFORCEMENT;
  const parsed = planItemsSchema.safeParse(data.items);
  if (!parsed.success) {
    return {
      hasConfirmedPlan: true,
      blockedTags: [],
      blockAllAdditions: true,
      painLimit: DEFAULT_PAIN_LIMIT,
      painLimitFromClinician: false,
      prescribed: [],
    };
  }
  return buildEnforcement(parsed.data);
}
