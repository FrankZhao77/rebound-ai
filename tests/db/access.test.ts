import { randomBytes, randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

// Runs against the real database with throwaway accounts, which it deletes afterward.
function loadEnv() {
  for (const line of readFileSync(".env.local", "utf8").split(/\r?\n/)) {
    const match = line.match(/^([A-Z_]+)=(.*)$/);
    if (match?.[1] && match[2]) process.env[match[1]] = match[2].trim();
  }
}

let admin: SupabaseClient;
let alice: SupabaseClient;
let bob: SupabaseClient;
let aliceId: string;
let bobId: string;
const pendingId = `test-pending-${randomUUID()}`;
const approvedId = `test-approved-${randomUUID()}`;

function publicClient() {
  return createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

async function makeUser() {
  const email = `test-${randomUUID()}@example.test`;
  const password = randomBytes(18).toString("base64url");
  const { data, error } = await admin.auth.admin.createUser({ email, password, email_confirm: true });
  if (error) throw error;
  const client = publicClient();
  const { error: signInError } = await client.auth.signInWithPassword({ email, password });
  if (signInError) throw signInError;
  return { client, id: data.user.id };
}

const exerciseRow = (id: string, status: string) => ({
  id, name: id, category: "mobility", body_areas: ["hips"], movement_tags: [], contraindications: ["none"], equipment: [],
  minutes: 1, dose: "1", steps: ["a"], easier: "a", stop_when: "a", content_hash: "x", status,
});

beforeAll(async () => {
  loadEnv();
  admin = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SECRET_KEY!, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  ({ client: alice, id: aliceId } = await makeUser());
  ({ client: bob, id: bobId } = await makeUser());
  const { error } = await admin.from("exercises").insert([exerciseRow(pendingId, "pending"), exerciseRow(approvedId, "approved")]);
  if (error) throw error;
});

afterAll(async () => {
  await admin.from("exercises").delete().in("id", [pendingId, approvedId]);
  if (aliceId) await admin.auth.admin.deleteUser(aliceId);
  if (bobId) await admin.auth.admin.deleteUser(bobId);
});

describe("private records", () => {
  it("creates a profile for each new account", async () => {
    const { data } = await alice.from("profiles").select("id").eq("id", aliceId).maybeSingle();
    expect(data?.id).toBe(aliceId);
  });

  it("hides one user's records from another", async () => {
    const { error } = await alice.from("checkins").insert({ user_id: aliceId, body: "private", outcome: "session" });
    expect(error).toBeNull();
    const { data: own } = await alice.from("checkins").select("id");
    expect(own?.length).toBe(1);
    const { data: other } = await bob.from("checkins").select("id");
    expect(other).toEqual([]);
    const { data: profiles } = await bob.from("profiles").select("id");
    expect(profiles?.map((row) => row.id)).toEqual([bobId]);
  });

  it("stops a user writing a record as someone else", async () => {
    const { error } = await bob.from("checkins").insert({ user_id: aliceId, body: "forged", outcome: "session" });
    expect(error).not.toBeNull();
    const { error: planError } = await bob.from("clinician_plans").insert({ user_id: aliceId, source_text: "forged" });
    expect(planError).not.toBeNull();
  });

  it("stops a user changing someone else's plan", async () => {
    const { data: plan } = await alice.from("clinician_plans").insert({ user_id: aliceId, source_text: "plan" }).select("id").single();
    await bob.from("clinician_plans").update({ source_text: "changed" }).eq("id", plan!.id);
    const { data } = await alice.from("clinician_plans").select("source_text").eq("id", plan!.id).single();
    expect(data?.source_text).toBe("plan");
    const { error } = await bob.rpc("confirm_plan", { p_plan_id: plan!.id, p_items: [] });
    expect(error).not.toBeNull();
  });

  it("keeps safety events from being edited or deleted", async () => {
    const { data: event } = await alice.from("safety_events").insert({ user_id: aliceId, kind: "urgent" }).select("id").single();
    await alice.from("safety_events").delete().eq("id", event!.id);
    const { data } = await alice.from("safety_events").select("id").eq("id", event!.id);
    expect(data?.length).toBe(1);
  });

  it("blocks visitors who aren't signed in", async () => {
    const { data } = await publicClient().from("checkins").select("id");
    expect(data ?? []).toEqual([]);
  });
});

describe("reviewed library", () => {
  it("shows users approved entries only", async () => {
    const { data } = await alice.from("exercises").select("id").in("id", [pendingId, approvedId]);
    expect(data?.map((row) => row.id)).toEqual([approvedId]);
  });

  it("stops ordinary users approving or changing entries", async () => {
    const { error } = await alice.rpc("approve_exercise", { p_id: pendingId });
    expect(error).not.toBeNull();
    await alice.from("exercises").update({ status: "approved" }).eq("id", pendingId);
    const { data } = await admin.from("exercises").select("status").eq("id", pendingId).single();
    expect(data?.status).toBe("pending");
  });

  it("stops users making themselves reviewers", async () => {
    const { error } = await alice.from("reviewers").insert({ user_id: aliceId, display_name: "Me" });
    expect(error).not.toBeNull();
    const { data } = await alice.rpc("is_reviewer");
    expect(data).toBe(false);
  });

  it("records who approved an entry and when", async () => {
    await admin.from("reviewers").insert({ user_id: bobId, display_name: "Test Reviewer" });
    const { error } = await bob.rpc("approve_exercise", { p_id: pendingId });
    expect(error).toBeNull();
    const { data } = await admin.from("exercises").select("status, reviewer_name, reviewed_by, reviewed_at").eq("id", pendingId).single();
    expect(data).toMatchObject({ status: "approved", reviewer_name: "Test Reviewer", reviewed_by: bobId });
    expect(data?.reviewed_at).toBeTruthy();
    await admin.from("reviewers").delete().eq("user_id", bobId);
  });
});

describe("AI limits", () => {
  const reserve = (client: SupabaseClient, overrides: object = {}) =>
    client.rpc("reserve_ai_call", { p_user: aliceId, p_kind: "test", p_daily_limit: 2, p_monthly_cap: 1000, p_estimate: 0, ...overrides }).single<{ result: string }>();

  it("can't be reached by users", async () => {
    const { error } = await alice.rpc("reserve_ai_call", { p_user: aliceId, p_kind: "test", p_daily_limit: 1000, p_monthly_cap: 1000, p_estimate: 0 });
    expect(error).not.toBeNull();
    const { data } = await alice.from("ai_calls").select("id");
    expect(data ?? []).toEqual([]);
  });

  it("enforces the daily limit per user", async () => {
    expect((await reserve(admin)).data?.result).toBe("ok");
    expect((await reserve(admin)).data?.result).toBe("ok");
    expect((await reserve(admin)).data?.result).toBe("user_limit");
  });

  it("has no per-user limit when none is given", async () => {
    for (let i = 0; i < 3; i++) expect((await reserve(admin, { p_user: bobId, p_daily_limit: null })).data?.result).toBe("ok");
  });

  it("enforces the overall spending cap", async () => {
    expect((await reserve(admin, { p_user: bobId, p_monthly_cap: 0, p_estimate: 0.01 })).data?.result).toBe("budget_cap");
  });
});

describe("Sprint 2 access rules", () => {
  it("keeps drafts, weights and reminders private", async () => {
    await alice.from("intake_drafts").upsert({ user_id: aliceId, answers: { goals: "private" } });
    await alice.from("weight_logs").insert({ user_id: aliceId, weight_lbs: 150 });
    await alice.from("reminder_prefs").upsert({ user_id: aliceId, enabled: true });
    for (const table of ["intake_drafts", "weight_logs", "reminder_prefs"]) {
      const { data } = await bob.from(table).select("user_id");
      expect(data ?? []).toEqual([]);
    }
  });

  it("stops users setting their own progression level", async () => {
    const { error } = await alice.from("progression").insert({ user_id: aliceId, level: 3, reason: "skip ahead" });
    expect(error).not.toBeNull();
  });

  it("refuses food logs unless tracking is on and no eating disorder history is reported", async () => {
    const entry = { user_id: aliceId, name: "Toast", calories: 100, logged_on: "2026-11-18" };
    expect((await alice.from("food_logs").insert(entry)).error).not.toBeNull();
    await admin.from("profiles").update({ calories_enabled: true }).eq("id", aliceId);
    expect((await alice.from("food_logs").insert(entry)).error).toBeNull();
    await admin.from("intakes").upsert({ user_id: aliceId, days_per_week: 3, minutes_per_session: 15, eating_disorder: true });
    expect((await alice.from("food_logs").insert(entry)).error).not.toBeNull();
  });

  it("lets only reviewers change safety rules, withdraw entries or see the dashboard", async () => {
    await alice.from("safety_settings").update({ default_pain_limit: 6 }).eq("id", 1);
    const { data: settings } = await admin.from("safety_settings").select("default_pain_limit").eq("id", 1).single();
    expect(settings?.default_pain_limit).not.toBe(6);
    expect((await alice.from("urgent_phrases").insert({ phrase: "test phrase", added_by: "me" })).error).not.toBeNull();
    expect((await alice.rpc("withdraw_exercise", { p_id: approvedId })).error).not.toBeNull();
    expect((await alice.rpc("edit_exercise", { p_id: approvedId, p_fields: {} })).error).not.toBeNull();
    expect((await alice.rpc("dashboard_stats", { p_days: 30 })).error).not.toBeNull();
  });

  it("keeps uploaded documents in each user's own folder", async () => {
    const file = new Blob(["%PDF-1.4"], { type: "application/pdf" });
    expect((await alice.storage.from("plan-uploads").upload(`${aliceId}/test.pdf`, file)).error).toBeNull();
    expect((await alice.storage.from("plan-uploads").upload(`${bobId}/forged.pdf`, file)).error).not.toBeNull();
    expect((await bob.storage.from("plan-uploads").download(`${aliceId}/test.pdf`)).error).not.toBeNull();
    await admin.storage.from("plan-uploads").remove([`${aliceId}/test.pdf`]);
  });
});

describe("push subscriptions", () => {
  it("lets a user save the same device again, but never another user's", async () => {
    const row = { user_id: aliceId, endpoint: `https://push.example.test/${randomUUID()}`, p256dh: "key", auth: "auth" };
    expect((await alice.from("push_subscriptions").upsert(row, { onConflict: "endpoint" })).error).toBeNull();
    expect((await alice.from("push_subscriptions").upsert({ ...row, p256dh: "new" }, { onConflict: "endpoint" })).error).toBeNull();
    expect((await bob.from("push_subscriptions").upsert({ ...row, user_id: bobId }, { onConflict: "endpoint" })).error).not.toBeNull();
    await admin.from("push_subscriptions").delete().eq("endpoint", row.endpoint);
  });
});

describe("profile: conditions and medications (KAN-46, KAN-47)", () => {
  it("keeps conditions and medications private", async () => {
    await alice.from("medications").insert({ user_id: aliceId, name: "Private medicine" });
    await alice.from("conditions").insert({ user_id: aliceId, name: "Private condition" });
    expect((await bob.from("medications").select("id")).data ?? []).toEqual([]);
    expect((await bob.from("conditions").select("id")).data ?? []).toEqual([]);
    expect((await bob.from("medications").insert({ user_id: aliceId, name: "Forged" })).error).not.toBeNull();
  });

  it("syncs conditions to the intake and requires fresh clearance for a new concerning one", async () => {
    await admin.from("intakes").upsert({ user_id: bobId, days_per_week: 3, minutes_per_session: 15, concerning: [], eating_disorder: false, clearance_confirmed_at: new Date().toISOString() });
    const { data: heart } = await bob.from("conditions").insert({ user_id: bobId, kind: "heart", name: "Heart" }).select("id").single();
    let { data: intake } = await admin.from("intakes").select("concerning, clearance_confirmed_at").eq("user_id", bobId).single();
    expect(intake).toMatchObject({ concerning: ["heart"], clearance_confirmed_at: null });

    await admin.from("intakes").update({ clearance_confirmed_at: new Date().toISOString() }).eq("user_id", bobId);
    await bob.from("conditions").update({ status: "past" }).eq("id", heart!.id);
    ({ data: intake } = await admin.from("intakes").select("concerning, clearance_confirmed_at").eq("user_id", bobId).single());
    expect(intake?.concerning).toEqual([]);
    expect(intake?.clearance_confirmed_at).not.toBeNull();
  });

  it("turns calorie tracking off for an eating disorder history, even when marked past", async () => {
    await admin.from("profiles").update({ calories_enabled: true }).eq("id", bobId);
    await bob.from("conditions").insert({ user_id: bobId, kind: "eating_disorder", name: "Eating disorder", status: "past" });
    const { data: intake } = await admin.from("intakes").select("eating_disorder").eq("user_id", bobId).single();
    const { data: profile } = await admin.from("profiles").select("calories_enabled").eq("id", bobId).single();
    expect(intake?.eating_disorder).toBe(true);
    expect(profile?.calories_enabled).toBe(false);
  });
});

describe("user control (KAN-50, KAN-51)", () => {
  it("keeps favorite and hidden exercises private", async () => {
    expect((await alice.from("exercise_prefs").insert({ user_id: aliceId, exercise_id: approvedId, pref: "hidden" })).error).toBeNull();
    expect((await bob.from("exercise_prefs").select("exercise_id")).data ?? []).toEqual([]);
    expect((await bob.from("exercise_prefs").insert({ user_id: aliceId, exercise_id: approvedId, pref: "favorite" })).error).not.toBeNull();
  });

  it("rejects schedules outside the allowed range", async () => {
    expect((await alice.from("profiles").update({ sessions_per_day: 11 }).eq("id", aliceId)).error).not.toBeNull();
    expect((await alice.from("profiles").update({ exercise_days: [7] }).eq("id", aliceId)).error).not.toBeNull();
    expect((await alice.from("profiles").update({ sessions_per_day: 2, exercise_days: [1, 3, 5] }).eq("id", aliceId)).error).toBeNull();
  });
});

describe("routines and personal details (KAN-52, KAN-53)", () => {
  it("keeps routines and personal details private", async () => {
    expect((await alice.from("user_routines").insert({ user_id: aliceId, name: "Mine", exercise_ids: [approvedId] })).error).toBeNull();
    expect((await alice.from("personal_details").upsert({ user_id: aliceId, full_name: "Alice Test", allergies: "Penicillin" })).error).toBeNull();
    expect((await bob.from("user_routines").select("id")).data ?? []).toEqual([]);
    expect((await bob.from("personal_details").select("user_id")).data ?? []).toEqual([]);
    expect((await bob.from("personal_details").upsert({ user_id: aliceId, full_name: "Forged" })).error).not.toBeNull();
  });

  it("rejects routines that are empty or too long", async () => {
    expect((await alice.from("user_routines").insert({ user_id: aliceId, name: "Empty", exercise_ids: [] })).error).not.toBeNull();
    expect((await alice.from("user_routines").insert({ user_id: aliceId, name: "Long", exercise_ids: Array(13).fill(approvedId) })).error).not.toBeNull();
  });
});
