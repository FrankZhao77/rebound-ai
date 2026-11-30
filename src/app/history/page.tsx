import { redirect } from "next/navigation";

// History moved into the profile (KAN-44). Old links still work.
export default function HistoryPage() {
  redirect("/profile?tab=history");
}
