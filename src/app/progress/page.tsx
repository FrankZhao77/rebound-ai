import { redirect } from "next/navigation";

// Progress moved into the profile. Old links still work.
export default function ProgressPage() {
  redirect("/profile?tab=progress");
}
