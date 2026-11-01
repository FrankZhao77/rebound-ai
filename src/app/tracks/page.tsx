import { PlainShell } from "@/components/app-shell";
import { TracksForm } from "@/components/tracks-form";
import { PageTitle } from "@/components/ui";
import { getProfile, requireUser } from "@/lib/data/context";

export default async function TracksPage() {
  const { supabase, userId } = await requireUser();
  const profile = await getProfile(supabase, userId);
  return (
    <PlainShell>
      <PageTitle title="What are you working on?" intro="Choose one or more." />
      <TracksForm selected={profile.tracks} />
    </PlainShell>
  );
}
