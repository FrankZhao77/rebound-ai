import { redirect } from "next/navigation";
import { getProfile, requireUser } from "@/lib/data/context";

// Sends each user to the next step they haven't finished.
export default async function Home() {
  const { supabase, userId } = await requireUser();
  const profile = await getProfile(supabase, userId);
  if (!profile.noticeAcceptedAt) redirect("/welcome");
  if (profile.tracks.length === 0) redirect("/tracks");

  const { data: intake } = await supabase.from("intakes").select("user_id").eq("user_id", userId).maybeSingle();
  if (!intake) redirect("/intake");

  if (profile.tracks.includes("rehab")) {
    const { data: plan } = await supabase
      .from("clinician_plans")
      .select("id")
      .eq("user_id", userId)
      .eq("status", "confirmed")
      .maybeSingle();
    if (!plan) redirect("/plan");
  }
  redirect("/today");
}
