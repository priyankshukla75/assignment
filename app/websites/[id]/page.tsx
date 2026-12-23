import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { AuthenticatedShell } from "@/components/dashboard/AuthenticatedShell";
import { RunAuditButton } from "@/components/websites/RunAuditButton";
import type { AuditReport } from "@/lib/audit/crawler.mjs";
import { db } from "@/lib/db";
import { getSession } from "@/lib/session";

export const runtime = "nodejs";

type AuditRun = {
  run_id: string;
  status: "queued" | "running" | "completed" | "failed";
  attempt: number;
  failure_reason: string | null;
  report: AuditReport | null;
  ai_suggestions: {
    provider: string;
    model: string | null;
    suggestions: Array<{ category: string; title: string; action: string }>;
  } | null;
  created_at: Date | string;
  completed_at: Date | string | null;
};

function formatDate(value: Date | string) {
  return new Date(value).toLocaleString();
}

export default async function WebsiteDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const session = await getSession();
  if (!session) redirect("/login");
  const { id } = await params;
  if (!/^\d+$/.test(id)) notFound();

  const [websites] = await db.query<{
    website_id: string;
    name: string;
    url: string;
    schedule: string;
    enabled: boolean;
    paused: boolean;
  }[]>(
    `SELECT website_id, name, url, schedule, enabled, paused
     FROM websites WHERE website_id = ? AND user_id = ?`,
    [id, session.userId],
  );
  const website = websites[0];
  if (!website) notFound();

  const [runs] = await db.query<AuditRun[]>(
    `SELECT run_id, status, attempt, failure_reason, report, ai_suggestions, created_at, completed_at
     FROM audit_runs WHERE website_id = ?
     ORDER BY created_at DESC LIMIT 50`,
    [website.website_id],
  );
  const latest = runs[0];
  const latestReportRun = runs.find((run) => run.report !== null);
  const report = latestReportRun?.report;

  return (
    <AuthenticatedShell session={session}>
      <nav className="mb-5 text-sm text-slate-600">
        <Link href="/websites" className="underline">Websites</Link> / {website.name}
      </nav>
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="break-words text-3xl font-semibold text-[#0B1C3D]">{website.name}</h1>
          <a href={website.url} target="_blank" rel="noreferrer" className="mt-2 block break-all text-sm text-blue-700 underline">
            {website.url}
          </a>
          <p className="mt-2 text-sm text-slate-600">
            {website.schedule.replaceAll("_", " ")} · {website.paused ? "Paused by plan limit" : website.enabled ? "Scheduled" : "Schedule disabled"}
          </p>
        </div>
        <RunAuditButton websiteId={website.website_id} disabled={website.paused} />
      </div>

      {latest && latest.status !== "completed" && (
        <div role={latest.status === "failed" ? "alert" : "status"} className={`mt-6 rounded-xl p-4 text-sm ${latest.status === "failed" ? "bg-red-50 text-red-800" : "bg-blue-50 text-blue-900"}`}>
          Latest run: <strong className="capitalize">{latest.status}</strong>
          {latest.failure_reason && <p className="mt-1">{latest.failure_reason}</p>}
        </div>
      )}

      {report && latestReportRun && (
        <section className="mt-8 space-y-6">
          <div className="rounded-2xl border border-slate-200 bg-white p-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-xl font-semibold text-[#0B1C3D]">Latest audit report</h2>
                <p className="mt-1 text-sm text-slate-500">Completed {latestReportRun.completed_at ? formatDate(latestReportRun.completed_at) : "recently"}</p>
              </div>
              <p className="text-3xl font-bold text-[#0B1C3D]">{report.overallScore}<span className="text-base font-medium text-slate-500"> / 100</span></p>
            </div>
            <div className="mt-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              {Object.entries(report.scores).map(([category, score]) => (
                <div key={category} className="rounded-lg bg-slate-50 p-3">
                  <p className="text-sm capitalize text-slate-600">{category}</p>
                  <p className="mt-1 text-xl font-semibold text-[#0B1C3D]">{score}/100</p>
                </div>
              ))}
            </div>
            <p className="mt-4 text-sm text-slate-600">
              {report.pagesScanned} page(s) scanned. Average response time: {report.checks.averageResponseMs} ms.
            </p>
          </div>

          <div className="rounded-2xl border border-slate-200 bg-white p-5">
            <h2 className="text-xl font-semibold text-[#0B1C3D]">Issues ({report.issues.length})</h2>
            {report.issues.length ? (
              <ul className="mt-4 space-y-3">
                {report.issues.map((issue, index) => (
                  <li key={`${issue.title}-${index}`} className="rounded-lg border border-slate-200 p-4">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-medium text-[#0B1C3D]">{issue.title}</span>
                      <span className="rounded-full bg-slate-100 px-2 py-0.5 text-xs capitalize text-slate-700">{issue.severity}</span>
                      <span className="text-xs capitalize text-slate-500">{issue.category}</span>
                    </div>
                    <p className="mt-2 text-sm text-slate-600">{issue.details}</p>
                    {issue.url && <p className="mt-1 break-all text-xs text-slate-500">{issue.url}</p>}
                  </li>
                ))}
              </ul>
            ) : <p className="mt-3 text-sm text-slate-600">No issues were found by these checks.</p>}
          </div>

          <div className="rounded-2xl border border-slate-200 bg-white p-5">
            <h2 className="text-xl font-semibold text-[#0B1C3D]">AI suggestions</h2>
            {latestReportRun.ai_suggestions?.provider === "unavailable_on_free" ? (
              <p className="mt-3 text-sm text-slate-600">AI suggestions are available on Pro and Business. The audit report is included on Free.</p>
            ) : latestReportRun.ai_suggestions?.suggestions?.length ? (
              <>
                <p className="mt-1 text-xs text-slate-500">Generated by {latestReportRun.ai_suggestions.provider}{latestReportRun.ai_suggestions.model ? ` · ${latestReportRun.ai_suggestions.model}` : ""}</p>
                <ul className="mt-4 space-y-3">
                  {latestReportRun.ai_suggestions.suggestions.map((suggestion, index) => (
                    <li key={`${suggestion.title}-${index}`} className="rounded-lg bg-slate-50 p-4">
                      <p className="font-medium text-[#0B1C3D]">{suggestion.title}</p>
                      <p className="mt-1 text-sm text-slate-600">{suggestion.action}</p>
                      <p className="mt-2 text-xs capitalize text-slate-500">{suggestion.category}</p>
                    </li>
                  ))}
                </ul>
              </>
            ) : <p className="mt-3 text-sm text-slate-600">No suggestions have been generated for this run.</p>}
          </div>

          <div className="rounded-2xl border border-slate-200 bg-white p-5">
            <h2 className="text-xl font-semibold text-[#0B1C3D]">Pages checked</h2>
            <ul className="mt-4 divide-y divide-slate-100">
              {report.pages.map((page) => (
                <li key={page.url} className="py-3">
                  <p className="break-all text-sm font-medium text-[#0B1C3D]">{page.url}</p>
                  <p className="mt-1 text-xs text-slate-600">
                    HTTP {page.status} · {page.durationMs} ms · {Math.round(page.byteSize / 1024)} KB · {page.imagesMissingAlt} image(s) missing alt
                  </p>
                  <p className="mt-1 text-xs text-slate-500">{page.title || "No title"}</p>
                </li>
              ))}
            </ul>
          </div>
        </section>
      )}

      <section className="mt-8 rounded-2xl border border-slate-200 bg-white p-5">
        <h2 className="text-xl font-semibold text-[#0B1C3D]">Run history</h2>
        {runs.length === 0 ? (
          <p className="mt-3 text-sm text-slate-600">No audit runs yet. Queue one to start building history.</p>
        ) : (
          <ul className="mt-3 divide-y divide-slate-100">
            {runs.map((run) => (
              <li key={run.run_id} className="flex flex-wrap items-center justify-between gap-2 py-3 text-sm">
                <span>{formatDate(run.created_at)}</span>
                <span className="capitalize">{run.status}</span>
                {run.report && <span>Score {run.report.overallScore}/100</span>}
                {run.failure_reason && <span className="text-red-700">{run.failure_reason}</span>}
                <span className="text-xs text-slate-500">Attempt {run.attempt}</span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </AuthenticatedShell>
  );
}
