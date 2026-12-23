import { randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import { db, inTransaction } from "@/lib/db";
import { getSession } from "@/lib/session";
import { AuditError, validatePublicWebsiteUrl } from "@/lib/audit/crawler.mjs";
import { enforceWebsiteAllowance, isScheduleCode, PlanLimitError, PLANS, SCHEDULE_MINUTES } from "@/lib/billing/plans";

export const runtime = "nodejs";

export async function GET() {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Authentication required." }, { status: 401 });

  try {
    const [rows] = await db.query<Record<string, unknown>[]>(
      `SELECT w.website_id, w.name, w.url, w.schedule, w.enabled, w.paused, w.created_at,
              latest.run_id AS latest_run_id, latest.status AS latest_run_status,
              latest.overall_score, latest.completed_at AS latest_run_at
       FROM websites w
       LEFT JOIN LATERAL (
         SELECT r.run_id, r.status, r.report->>'overallScore' AS overall_score, r.completed_at
         FROM audit_runs r
         WHERE r.website_id = w.website_id
         ORDER BY r.created_at DESC
         LIMIT 1
       ) latest ON TRUE
       WHERE w.user_id = ?
       ORDER BY w.created_at DESC`,
      [session.userId],
    );
    return NextResponse.json({ websites: rows });
  } catch (error) {
    console.error("Could not load websites:", error);
    return NextResponse.json({ error: "Could not load websites." }, { status: 500 });
  }
}

export async function POST(request: Request) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Authentication required." }, { status: 401 });

  try {
    const body = await request.json();
    const rawUrl = typeof body.url === "string" ? body.url.trim() : "";
    const name = typeof body.name === "string" ? body.name.trim() : "";
    const schedule = body.schedule ?? "daily";
    if (!rawUrl || (name && name.length > 120) || !isScheduleCode(schedule)) {
      return NextResponse.json({ error: "Enter a valid website name, URL, and schedule." }, { status: 400 });
    }

    await enforceWebsiteAllowance(session.userId, schedule);
    const validated = await validatePublicWebsiteUrl(rawUrl);
    const websiteName = name || new URL(validated.normalizedUrl).hostname;
    const initialRunKey = `initial:${randomUUID()}`;
    const websiteId = await inTransaction(async (client) => {
      const access = await enforceWebsiteAllowance(session.userId, schedule, undefined, client);
      const websiteRows = await client.query<{ website_id: string }>(
        `INSERT INTO websites (user_id, name, url, schedule, next_run_at)
         VALUES ($1, $2, $3, $4, CURRENT_TIMESTAMP + make_interval(mins => $5::integer))
         RETURNING website_id`,
        [session.userId, websiteName, validated.normalizedUrl, schedule, SCHEDULE_MINUTES[schedule]],
      );
      const website = websiteRows.rows[0];
      if (!website) throw new Error("Website creation did not return an ID.");
      await client.query(
        `INSERT INTO audit_runs (website_id, run_key, source, status, priority)
         VALUES ($1, $2, 'manual', 'queued', $3)`,
        [website.website_id, initialRunKey, PLANS[access.effectivePlan].priority],
      );
      return website.website_id;
    });
    return NextResponse.json({ websiteId, message: "Website saved. Its first audit is queued." }, { status: 201 });
  } catch (error) {
    if (error instanceof PlanLimitError) {
      return NextResponse.json({ error: error.message }, { status: 409 });
    }
    if (error instanceof AuditError) {
      return NextResponse.json({ error: error.message }, { status: error.retryable ? 503 : 400 });
    }
    if (typeof error === "object" && error !== null && "code" in error && error.code === "23505") {
      return NextResponse.json({ error: "This website has already been added to your account." }, { status: 409 });
    }
    console.error("Could not create website:", error);
    return NextResponse.json({ error: "Could not add the website." }, { status: 500 });
  }
}
