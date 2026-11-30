import { conditionLabel, EATING_DISORDER } from "@/lib/safety/concerning";
import type { Db } from "./context";

export type ConditionRow = {
  id: string;
  kind: string | null;
  name: string;
  status: "current" | "past";
  since: string | null;
  note: string | null;
};

export async function listConditions(supabase: Db, userId: string): Promise<ConditionRow[]> {
  const { data } = await supabase
    .from("conditions")
    .select("id, kind, name, status, since, note")
    .eq("user_id", userId)
    .order("status")
    .order("created_at");
  return (data ?? []) as ConditionRow[];
}

// Names of current conditions the user added themselves, for the clearance check.
export async function otherConditionTexts(supabase: Db, userId: string): Promise<string[]> {
  const { data } = await supabase.from("conditions").select("name, note").eq("user_id", userId).eq("status", "current").is("kind", null);
  return (data ?? []).map((row) => `${row.name} ${row.note ?? ""}`);
}

// Makes the condition list match the intake checkboxes (KAN-46). Ticked boxes become current
// conditions, and unticked ones become past. Runs before the intake itself is saved, because the
// database clears clearance when a new concerning condition appears.
export async function syncIntakeConditions(
  supabase: Db,
  userId: string,
  concerning: readonly string[],
  eatingDisorder: boolean | null,
) {
  const rows = (await listConditions(supabase, userId)).filter((row) => row.kind !== null);
  const wanted = [...concerning, ...(eatingDisorder ? [EATING_DISORDER.id] : [])];

  for (const kind of wanted) {
    const existing = rows.filter((row) => row.kind === kind);
    if (existing.some((row) => row.status === "current")) continue;
    const past = existing[0];
    if (past) await supabase.from("conditions").update({ status: "current", updated_at: new Date().toISOString() }).eq("id", past.id);
    else await supabase.from("conditions").insert({ user_id: userId, kind, name: conditionLabel(kind) ?? kind });
  }

  for (const row of rows) {
    if (wanted.includes(row.kind!) || row.status !== "current") continue;
    // The eating disorder box only appears for weight management, so it's left alone unless shown.
    if (row.kind === EATING_DISORDER.id) {
      if (eatingDisorder === false) await supabase.from("conditions").delete().eq("id", row.id);
      continue;
    }
    await supabase.from("conditions").update({ status: "past", updated_at: new Date().toISOString() }).eq("id", row.id);
  }
}
