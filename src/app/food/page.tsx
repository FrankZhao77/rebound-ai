import Link from "next/link";
import { deleteFood } from "@/app/actions/tracking";
import { AppShell } from "@/components/app-shell";
import { FoodForm } from "@/components/tracking-forms";
import { Alert, Card, PageTitle } from "@/components/ui";
import { getProfile, isReviewer, requireUser } from "@/lib/data/context";

const dateFormat = new Intl.DateTimeFormat("en-US", { weekday: "short", month: "short", day: "numeric", timeZone: "UTC" });

// Optional manual calorie log (KAN-19). It shows estimated totals only: no targets, and no
// suggestion to make up for food with exercise.
export default async function FoodPage() {
  const { supabase, userId } = await requireUser();
  const [profile, reviewer, { data: intake }] = await Promise.all([
    getProfile(supabase, userId),
    isReviewer(supabase),
    supabase.from("intakes").select("eating_disorder").eq("user_id", userId).maybeSingle(),
  ]);
  const disabled = !profile.caloriesEnabled || intake?.eating_disorder === true;

  const { data: foods } = disabled
    ? { data: [] }
    : await supabase.from("food_logs").select("id, name, calories, logged_on").order("logged_on", { ascending: false }).order("created_at", { ascending: false }).limit(100);
  const days = new Map<string, { id: string; name: string; calories: number }[]>();
  for (const food of foods ?? []) days.set(food.logged_on, [...(days.get(food.logged_on) ?? []), food]);

  return (
    <AppShell reviewer={reviewer}>
      <PageTitle title="Food log" intro="Optional. Totals are estimates from what you enter." />
      {disabled ? (
        intake?.eating_disorder ? (
          <Alert tone="info">
            <p>Calorie tracking is turned off because you shared an eating disorder history. If food or eating feels hard right now, please talk with your clinician.</p>
          </Alert>
        ) : (
          <Alert tone="info"><p>Calorie tracking is off. You can turn it on in <Link href="/settings" className="underline">Settings</Link>.</p></Alert>
        )
      ) : (
        <div className="space-y-4">
          <Card><FoodForm /></Card>
          {[...days.entries()].map(([day, entries]) => (
            <Card key={day}>
              <div className="flex items-baseline justify-between">
                <h2 className="font-semibold">{dateFormat.format(new Date(`${day}T00:00:00Z`))}</h2>
                <p className="text-sm">About {entries.reduce((sum, entry) => sum + entry.calories, 0).toLocaleString("en-US")} calories (estimate)</p>
              </div>
              <ul className="mt-2 divide-y divide-line text-sm">
                {entries.map((entry) => (
                  <li key={entry.id} className="flex items-center justify-between py-1">
                    <span>{entry.name}: {entry.calories}</span>
                    <form action={deleteFood}><input type="hidden" name="id" value={entry.id} /><button type="submit" className="min-h-11 px-2 text-xs text-muted underline">Remove</button></form>
                  </li>
                ))}
              </ul>
            </Card>
          ))}
        </div>
      )}
    </AppShell>
  );
}
