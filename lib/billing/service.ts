import { inTransaction } from "@/lib/db";
import { PLANS, type PlanCode } from "@/lib/billing/plans";

export type BillingEventType =
  | "payment_succeeded"
  | "plan_changed"
  | "subscription_cancelled"
  | "payment_failed";

export type BillingEvent = {
  eventId: string;
  eventType: BillingEventType;
  userId: string;
  plan?: PlanCode;
  payload?: Record<string, unknown>;
};

export async function applyBillingEvent(event: BillingEvent): Promise<boolean> {
  return inTransaction(async (client) => {
    const accepted = await client.query(
      `INSERT INTO billing_events (event_id, event_type, user_id, payload)
       VALUES ($1, $2, $3, $4::jsonb)
       ON CONFLICT (event_id) DO NOTHING
       RETURNING event_id`,
      [event.eventId, event.eventType, event.userId, JSON.stringify(event.payload ?? {})],
    );
    if (accepted.rowCount === 0) return false;

    const newPlan = event.eventType === "subscription_cancelled"
      ? "free"
      : event.plan;
    if (event.eventType !== "payment_failed" && !newPlan) {
      throw new Error("Billing event is missing its plan.");
    }

    const status = event.eventType === "payment_failed"
      ? "past_due"
      : event.eventType === "subscription_cancelled"
        ? "canceled"
        : "active";
    await client.query(
      `INSERT INTO subscriptions (user_id, plan, status, provider, updated_at)
       VALUES ($1, $2, $3, 'mock', CURRENT_TIMESTAMP)
       ON CONFLICT (user_id) DO UPDATE
       SET plan = EXCLUDED.plan, status = EXCLUDED.status,
           provider = EXCLUDED.provider, updated_at = CURRENT_TIMESTAMP`,
      [event.userId, newPlan ?? "free", status],
    );

    const effectivePlan = status === "active" ? (newPlan ?? "free") : "free";
    const limit = PLANS[effectivePlan].websiteLimit;
    const maxSchedule = PLANS[effectivePlan].shortestSchedule;
    await client.query(
      `WITH ranked AS (
         SELECT website_id,
                ROW_NUMBER() OVER (ORDER BY created_at ASC, website_id ASC) AS position
         FROM websites
         WHERE user_id = $1
       )
       UPDATE websites w
       SET paused = CASE WHEN $2::integer IS NULL THEN FALSE ELSE ranked.position > $2 END,
           schedule = CASE
             WHEN $3 = 'daily' AND w.schedule <> 'daily' THEN 'daily'
             WHEN $3 = 'hourly' AND w.schedule = 'every_15_minutes' THEN 'hourly'
             ELSE w.schedule
           END,
           updated_at = CURRENT_TIMESTAMP
       FROM ranked
       WHERE w.website_id = ranked.website_id`,
      [event.userId, limit, maxSchedule],
    );
    return true;
  });
}
