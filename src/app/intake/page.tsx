import { PlainShell } from "@/components/app-shell";
import { IntakeForm, type IntakeValues } from "@/components/intake-form";
import { PageTitle } from "@/components/ui";
import { requireUser } from "@/lib/data/context";
import { needsClearance } from "@/lib/safety/concerning";

export default async function IntakePage({ searchParams }: { searchParams: Promise<{ clearance?: string }> }) {
  const { supabase, userId } = await requireUser();
  const { clearance } = await searchParams;
  const { data } = await supabase.from("intakes").select("*").eq("user_id", userId).maybeSingle();
  const showClearance =
    clearance === "1" || (data !== null && needsClearance(data.concerning, data.health_history) && data.clearance_confirmed_at === null);

  return (
    <PlainShell>
      <PageTitle title="About you" intro="A few details so sessions start from where you are now." />
      <IntakeForm values={data as IntakeValues | null} showClearance={showClearance} />
    </PlainShell>
  );
}
