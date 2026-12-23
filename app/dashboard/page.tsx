import Link from "next/link";
import { redirect } from "next/navigation";
import { AuthenticatedShell } from "@/components/dashboard/AuthenticatedShell";
import { getSubscriptionAccess } from "@/lib/billing/plans";
import { db } from "@/lib/db";
import { getSession } from "@/lib/session";

type DashboardRun = {
  run_id: string;
  name: string;
  status: string;
  overall_score: string | null;
  created_at: Date | string;
};

export default async function DashboardPage() {
  const session = await getSession();
  if (!session) redirect("/login");

  const [subscription, [websiteCounts], [auditCounts], [recentRuns]] = await Promise.all([
    getSubscriptionAccess(session.userId),
    db.query<{ total: string; enabled: string }[]>(
      `SELECT COUNT(*) AS total,
              COUNT(*) FILTER (WHERE enabled = TRUE AND paused = FALSE) AS enabled
       FROM websites WHERE user_id = ?`,
      [session.userId],
    ),
    db.query<{ waiting: string; completed: string }[]>(
      `SELECT COUNT(*) FILTER (WHERE r.status = 'completed') AS completed,
              COUNT(*) FILTER (WHERE r.status IN ('queued', 'running')) AS waiting
       FROM audit_runs r JOIN websites w ON w.website_id = r.website_id
       WHERE w.user_id = ?`,
      [session.userId],
    ),
    db.query<DashboardRun[]>(
      `SELECT r.run_id, w.name, r.status, r.report->>'overallScore' AS overall_score, r.created_at
       FROM audit_runs r JOIN websites w ON w.website_id = r.website_id
       WHERE w.user_id = ?
       ORDER BY r.created_at DESC LIMIT 5`,
      [session.userId],
    ),
  ]);
  const websiteCount = Number(websiteCounts[0]?.total ?? 0);
  const enabledCount = Number(websiteCounts[0]?.enabled ?? 0);
  const auditCount = Number(auditCounts[0]?.completed ?? 0);
  const queuedCount = Number(auditCounts[0]?.waiting ?? 0);

  return (
    <AuthenticatedShell session={session}>
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-sm text-slate-500">Dashboard</p>
          <h1 className="mt-1 text-3xl font-semibold text-[#0B1C3D]">
            Welcome{session.name ? `, ${session.name}` : ""}
          </h1>
          <p className="mt-2 text-slate-600">Monitor website health and improve your audit scores.</p>
        </div>
        <Link href="/websites" className="rounded-lg bg-[#0B1C3D] px-4 py-2.5 text-sm font-medium text-white">Manage websites</Link>
      </div>

      <section aria-label="Account overview" className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {[
          ["Plan", subscription.effectivePlan[0].toUpperCase() + subscription.effectivePlan.slice(1)],
          ["Websites", `${enabledCount} active / ${websiteCount} total`],
          ["Completed audits", String(auditCount)],
          ["Waiting or running", String(Math.max(0, queuedCount))],
        ].map(([label, value]) => (
          <article key={label} className="rounded-2xl border border-slate-200 bg-white p-5">
            <p className="text-sm text-slate-500">{label}</p>
            <p className="mt-2 text-xl font-semibold text-[#0B1C3D]">{value}</p>
          </article>
        ))}
      </section>

      <section className="mt-8 rounded-2xl border border-slate-200 bg-white p-5">
        <div className="flex items-center justify-between gap-3">
          <h2 className="text-xl font-semibold text-[#0B1C3D]">Recent audit runs</h2>
          <Link href="/websites" className="text-sm text-[#0B1C3D] underline">View websites</Link>
        </div>
        {recentRuns.length === 0 ? (
          <div className="py-8 text-center">
            <p className="text-slate-600">No audit activity yet.</p>
            <Link href="/websites" className="mt-3 inline-block text-sm font-medium text-[#0B1C3D] underline">Add your first website</Link>
          </div>
        ) : (
          <ul className="mt-4 divide-y divide-slate-100">
            {recentRuns.map((run) => (
              <li key={run.run_id} className="flex flex-wrap items-center justify-between gap-2 py-3 text-sm">
                <span className="font-medium text-[#0B1C3D]">{run.name}</span>
                <span className="capitalize text-slate-600">{run.status}</span>
                {run.overall_score && <span className="text-slate-600">Score {run.overall_score}/100</span>}
                <time className="text-xs text-slate-500">{new Date(run.created_at).toLocaleString()}</time>
              </li>
            ))}
          </ul>
        )}
      </section>
    </AuthenticatedShell>
  );
}
