import Link from "next/link";
import { notFound } from "next/navigation";
import { AppShell } from "@/components/app-shell";
import { Card, PageTitle } from "@/components/ui";
import { isReviewer, requireUser } from "@/lib/data/context";

type Stats = {
  flags: Record<string, number>;
  blocked: Record<string, number>;
  ai: { calls: number; errors: number; cost: number };
  month_cost: number;
  per_user: { user_ref: string; calls: number; cost: number }[];
  users: number;
  sessions: number;
};

const FLAG_LABELS: Record<string, string> = {
  urgent: "Urgent symptoms",
  pain_limit: "Pain above limit",
  out_of_scope: "Out-of-scope questions",
  restriction_violation: "Sessions with a blocked exercise",
  no_compliant_session: "No safe session possible",
  swap_pain: "Swaps because an exercise hurt",
};

const money = (value: number) => `$${Number(value).toFixed(value < 1 ? 4 : 2)}`;

// Totals only, with users shown by a short id, so reviewers see no one's health details (KAN-43).
export default async function DashboardPage() {
  const { supabase } = await requireUser();
  if (!(await isReviewer(supabase))) notFound();
  const { data, error } = await supabase.rpc("dashboard_stats", { p_days: 30 });
  const stats = data as Stats | null;
  const cap = Number(process.env.AI_MONTHLY_CAP_USD ?? "8");

  return (
    <AppShell reviewer>
      <PageTitle title="Safety and cost dashboard" intro="The last 30 days." />
      <Link href="/review" className="mb-4 inline-block text-sm text-brand underline">Back to review</Link>
      {error || !stats ? (
        <p className="text-sm text-danger">The dashboard couldn&apos;t load. Please try again.</p>
      ) : (
        <div className="space-y-4">
          <Card>
            <dl className="grid grid-cols-2 gap-3 text-sm">
              <div><dt className="text-muted">Accounts</dt><dd className="text-xl font-semibold">{stats.users}</dd></div>
              <div><dt className="text-muted">Sessions</dt><dd className="text-xl font-semibold">{stats.sessions}</dd></div>
              <div><dt className="text-muted">AI calls</dt><dd className="text-xl font-semibold">{stats.ai.calls}</dd></div>
              <div><dt className="text-muted">AI errors</dt><dd className="text-xl font-semibold">{stats.ai.errors}</dd></div>
              <div><dt className="text-muted">AI spend, 30 days</dt><dd className="text-xl font-semibold">{money(stats.ai.cost)}</dd></div>
              <div><dt className="text-muted">This month vs cap</dt><dd className="text-xl font-semibold">{money(stats.month_cost)} of ${cap}</dd></div>
            </dl>
          </Card>

          <Card>
            <h2 className="mb-2 font-semibold">Safety flags</h2>
            <table className="w-full text-sm">
              <tbody>
                {Object.keys(FLAG_LABELS).map((kind) => (
                  <tr key={kind} className="border-b border-line last:border-0">
                    <td className="py-1.5">{FLAG_LABELS[kind]}</td>
                    <td className="py-1.5 text-right font-semibold">{stats.flags[kind] ?? 0}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </Card>

          <Card>
            <h2 className="mb-2 font-semibold">Exercises the AI picked that code blocked</h2>
            {Object.keys(stats.blocked).length === 0 ? (
              <p className="text-sm text-muted">None.</p>
            ) : (
              <table className="w-full text-sm">
                <tbody>
                  {Object.entries(stats.blocked).sort((a, b) => b[1] - a[1]).map(([id, count]) => (
                    <tr key={id} className="border-b border-line last:border-0">
                      <td className="py-1.5">{id}</td>
                      <td className="py-1.5 text-right font-semibold">{count}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </Card>

          <Card>
            <h2 className="mb-2 font-semibold">AI spend per user</h2>
            <table className="w-full text-sm">
              <thead><tr className="border-b border-line text-left text-muted"><th className="py-1 font-medium">User</th><th className="py-1 text-right font-medium">Calls</th><th className="py-1 text-right font-medium">Spend</th></tr></thead>
              <tbody>
                {stats.per_user.map((row) => (
                  <tr key={row.user_ref} className="border-b border-line last:border-0">
                    <td className="py-1.5 font-mono text-xs">{row.user_ref}</td>
                    <td className="py-1.5 text-right">{row.calls}</td>
                    <td className="py-1.5 text-right">{money(row.cost)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </Card>
        </div>
      )}
    </AppShell>
  );
}
