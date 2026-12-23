import { randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import { db, inTransaction } from "@/lib/db";
import { getSession } from "@/lib/session";
import { AuditError, validatePublicWebsiteUrl } from "@/lib/audit/crawler.mjs";
import { enforceWebsiteAllowance, isScheduleCode, PlanLimitError, PLANS, SCHEDULE_MINUTES } from "@/lib/billing/plans";

export const runtime = "nodejs";

type RouteContext = { params: Promise<{ id: string }> };

export async function PATCH(request: Request, { params }: RouteContext) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Authentication required." }, { status: 401 });
  const { id } = await params;
  if (!/^\d+$/.test(id)) return NextResponse.json({ error: "Invalid website ID." }, { status: 400 });

  try {
    const [existingRows] = await db.query<{
      website_id: string; url: string; name: string; schedule: string; enabled: boolean; paused: boolean;
    }[]>(
      "SELECT website_id, url, name, schedule, enabled, paused FROM websites WHERE website_id = ? AND user_id = ?",
      [id, session.userId],
    );
    const existing = existingRows[0];
    if (!existing) return NextResponse.json({ error: "Website not found." }, { status: 404 });

    const body = await request.json();
    const name = body.name === undefined ? existing.name : typeof body.name === "string" ? body.name.trim() : "";
    const schedule = body.schedule === undefined ? existing.schedule : body.schedule;
    const enabled = body.enabled === undefined ? existing.enabled : body.enabled;
    const rawUrl = body.url === undefined ? existing.url : typeof body.url === "string" ? body.url.trim() : "";
    if (!name || name.length > 120 || !isScheduleCode(schedule) || typeof enabled !== "boolean" || !rawUrl) {
      return NextResponse.json({ error: "Enter a valid name, URL, schedule, and enabled state." }, { status: 400 });
    }

    await enforceWebsiteAllowance(session.userId, schedule, id);
    const validated = rawUrl === existing.url ? { normalizedUrl: existing.url } : await validatePublicWebsiteUrl(rawUrl);
    const urlChanged = validated.normalizedUrl !== existing.url;
    const scheduleChanged = schedule !== existing.schedule || (!existing.enabled && enabled);
    const updated = await inTransaction(async (client) => {
      const access = await enforceWebsiteAllowance(session.userId, schedule, id, client);
      const rows = await client.query<{ website_id: string }>(
        `UPDATE websites
         SET name = $1, url = $2, schedule = $3, enabled = $4,
             next_run_at = CASE WHEN $5 THEN CURRENT_TIMESTAMP + make_interval(mins => $6::integer) ELSE next_run_at END,
             updated_at = CURRENT_TIMESTAMP
         WHERE website_id = $7 AND user_id = $8
         RETURNING website_id`,
        [name, validated.normalizedUrl, schedule, enabled, scheduleChanged, SCHEDULE_MINUTES[schedule], id, session.userId],
      );
      if (!rows.rows[0]) return false;
      if (urlChanged) {
        await client.query(
          `INSERT INTO audit_runs (website_id, run_key, source, status, priority)
           VALUES ($1, $2, 'manual', 'queued', $3)`,
          [id, `edit:${randomUUID()}`, PLANS[access.effectivePlan].priority],
        );
      }
      return true;
    });
    if (!updated) return NextResponse.json({ error: "Website not found." }, { status: 404 });
    return NextResponse.json({
      websiteId: id,
      message: urlChanged ? "Website updated. An audit of the new URL is queued." : "Website updated.",
    });
  } catch (error) {
    if (error instanceof PlanLimitError) return NextResponse.json({ error: error.message }, { status: 409 });
    if (error instanceof AuditError) return NextResponse.json({ error: error.message }, { status: error.retryable ? 503 : 400 });
    if (typeof error === "object" && error !== null && "code" in error && error.code === "23505") {
      return NextResponse.json({ error: "Another website already uses this URL." }, { status: 409 });
    }
    console.error("Could not update website:", error);
    return NextResponse.json({ error: "Could not update the website." }, { status: 500 });
  }
}

export async function DELETE(_request: Request, { params }: RouteContext) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Authentication required." }, { status: 401 });
  const { id } = await params;
  if (!/^\d+$/.test(id)) return NextResponse.json({ error: "Invalid website ID." }, { status: 400 });

  try {
    const [rows] = await db.query<{ website_id: string }[]>(
      "DELETE FROM websites WHERE website_id = ? AND user_id = ? RETURNING website_id",
      [id, session.userId],
    );
    if (!rows[0]) return NextResponse.json({ error: "Website not found." }, { status: 404 });
    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("Could not delete website:", error);
    return NextResponse.json({ error: "Could not delete the website." }, { status: 500 });
  }
}
