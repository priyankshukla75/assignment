import { redirect } from "next/navigation";
import { AuthenticatedShell } from "@/components/dashboard/AuthenticatedShell";
import { WebsiteManager, type WebsiteItem } from "@/components/websites/WebsiteManager";
import { getSession } from "@/lib/session";
import { getSubscriptionAccess } from "@/lib/billing/plans";
import { db } from "@/lib/db";

export const runtime = "nodejs";

export default async function WebsitesPage() {
  const session = await getSession();
  if (!session) redirect("/login");

  const subscription = await getSubscriptionAccess(session.userId);
  const [rows] = await db.query<WebsiteItem[]>(
    `SELECT w.website_id, w.name, w.url, w.schedule, w.enabled, w.paused,
            latest.status AS latest_run_status,
            latest.report->>'overallScore' AS overall_score,
            latest.completed_at AS latest_run_at
     FROM websites w
     LEFT JOIN LATERAL (
       SELECT r.status, r.report, r.completed_at
       FROM audit_runs r
       WHERE r.website_id = w.website_id
       ORDER BY r.created_at DESC
       LIMIT 1
     ) latest ON TRUE
     WHERE w.user_id = ?
     ORDER BY w.created_at DESC`,
    [session.userId],
  );

  return (
    <AuthenticatedShell session={session}>
      <h1 className="text-3xl font-semibold text-[#0B1C3D]">Your websites</h1>
      <p className="mb-6 mt-2 text-slate-600">
        Plan: <span className="capitalize font-medium">{subscription.effectivePlan}</span>. Add and manage public website audits.
      </p>
      <WebsiteManager initialWebsites={rows} plan={subscription.effectivePlan} />
    </AuthenticatedShell>
  );
}
