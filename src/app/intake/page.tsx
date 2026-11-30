import { PlainShell } from "@/components/app-shell";
import { IntakeForm, type IntakeValues } from "@/components/intake-form";
import { PageTitle } from "@/components/ui";
import { getProfile, requireUser } from "@/lib/data/context";
import { needsClearance } from "@/lib/safety/concerning";
import { otherConditionTexts } from "@/lib/data/conditions";

export default async function IntakePage({ searchParams }: { searchParams: Promise<{ clearance?: string }> }) {
  const { supabase, userId } = await requireUser();
  const { clearance } = await searchParams;
  const [{ data }, { data: draft }, profile, otherConditions] = await Promise.all([
    supabase.from("intakes").select("*").eq("user_id", userId).maybeSingle(),
    supabase.from("intake_drafts").select("answers").eq("user_id", userId).maybeSingle(),
    getProfile(supabase, userId),
    otherConditionTexts(supabase, userId),
  ]);
  const values = (draft?.answers ?? data) as IntakeValues | null;
  const showClearance =
    clearance === "1" || (data !== null && needsClearance(data.concerning, data.health_history, otherConditions) && data.clearance_confirmed_at === null);

  return (
    <PlainShell>
      <PageTitle title="About you" intro="A few details so sessions start from where you are now. You can edit these any time." />
      <IntakeForm values={values} showClearance={showClearance} weightTrack={profile.tracks.includes("weight")} fromDraft={Boolean(draft)} />
    </PlainShell>
  );
}
