import { randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import { db, inTransaction } from "@/lib/db";
import { getSession } from "@/lib/session";
import { enforceWebsiteAllowance, PlanLimitError, PLANS } from "@/lib/billing/plans";

type RouteContext = { params: Promise<{ id: string }> };

export async function GET(_request: Request, { params }: RouteContext) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Authentication required." }, { status: 401 });
  const { id } = await params;
  if (!/^\d+$/.test(id)) return NextResponse.json({ error: "Invalid website ID." }, { status: 400 });

  try {
    const [websiteRows] = await db.query<{ website_id: string }[]>(
      "SELECT website_id FROM websites WHERE website_id = ? AND user_id = ?",
      [id, session.userId],
    );
    if (!websiteRows[0]) return NextResponse.json({ error: "Website not found." }, { status: 404 });
    const [runs] = await db.query<Record<string, unknown>[]>(
      `SELECT run_id, status, attempt, failure_reason, report, ai_suggestions, created_at, started_at, completed_at
       FROM audit_runs WHERE website_id = ?
       ORDER BY created_at DESC LIMIT 50`,
      [id],
    );
    return NextResponse.json({ runs });
  } catch (error) {
    console.error("Could not load audit history:", error);
    return NextResponse.json({ error: "Could not load audit history." }, { status: 500 });
  }
}

export async function POST(request: Request, { params }: RouteContext) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Authentication required." }, { status: 401 });
  const { id } = await params;
  if (!/^\d+$/.test(id)) return NextResponse.json({ error: "Invalid website ID." }, { status: 400 });

  try {
    const [websites] = await db.query<{ website_id: string; schedule: "daily" | "hourly" | "every_15_minutes"; paused: boolean }[]>(
      "SELECT website_id, schedule, paused FROM websites WHERE website_id = ? AND user_id = ?",
      [id, session.userId],
    );
    const snapshot = websites[0];
    if (!snapshot) return NextResponse.json({ error: "Website not found." }, { status: 404 });
    const idempotencyKey = request.headers.get("idempotency-key")?.trim() || randomUUID();
    if (idempotencyKey.length > 128 || !/^[A-Za-z0-9._:-]+$/.test(idempotencyKey)) {
      return NextResponse.json({ error: "Invalid idempotency key." }, { status: 400 });
    }
    await enforceWebsiteAllowance(session.userId, snapshot.schedule, id);
    const result = await inTransaction(async (client) => {
      await enforceWebsiteAllowance(session.userId, snapshot.schedule, id, client);
      const current = await client.query<{ website_id: string; schedule: "daily" | "hourly" | "every_15_minutes"; paused: boolean }>(
        "SELECT website_id, schedule, paused FROM websites WHERE website_id = $1 AND user_id = $2 FOR UPDATE",
        [id, session.userId],
      );
      const website = current.rows[0];
      if (!website) return { error: "Website not found.", status: 404 as const };
      if (website.paused) return { error: "This website is paused because of your plan limits.", status: 409 as const };
      const access = await enforceWebsiteAllowance(session.userId, website.schedule, id, client);
      const inserted = await client.query<{ run_id: string }>(
        `INSERT INTO audit_runs (website_id, run_key, source, status, priority)
         VALUES ($1, $2, 'manual', 'queued', $3)
         ON CONFLICT (website_id, run_key) DO NOTHING
         RETURNING run_id`,
        [id, `manual:${idempotencyKey}`, PLANS[access.effectivePlan].priority],
      );
      let runId = inserted.rows[0]?.run_id;
      if (!runId) {
        const existing = await client.query<{ run_id: string }>(
          "SELECT run_id FROM audit_runs WHERE website_id = $1 AND run_key = $2",
          [id, `manual:${idempotencyKey}`],
        );
        runId = existing.rows[0]?.run_id;
      }
      return { runId };
    });
    if ("error" in result) return NextResponse.json({ error: result.error }, { status: result.status });
    const runId = result.runId;
    return NextResponse.json({ runId, status: "queued" }, { status: 202 });
  } catch (error) {
    if (error instanceof PlanLimitError) return NextResponse.json({ error: error.message }, { status: 409 });
    console.error("Could not queue audit:", error);
    return NextResponse.json({ error: "Could not queue an audit." }, { status: 500 });
  }
}
