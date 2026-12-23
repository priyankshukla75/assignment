import { db } from "@/lib/db";
import type { PoolClient } from "pg";

export type PlanCode = "free" | "pro" | "business";
export type ScheduleCode = "daily" | "hourly" | "every_15_minutes";

export const PLANS: Record<PlanCode, {
  label: string;
  websiteLimit: number | null;
  shortestSchedule: ScheduleCode;
  aiSuggestions: boolean;
  priority: number;
}> = {
  free: {
    label: "Free",
    websiteLimit: 1,
    shortestSchedule: "daily",
    aiSuggestions: false,
    priority: 1,
  },
  pro: {
    label: "Pro",
    websiteLimit: 10,
    shortestSchedule: "hourly",
    aiSuggestions: true,
    priority: 5,
  },
  business: {
    label: "Business",
    websiteLimit: null,
    shortestSchedule: "every_15_minutes",
    aiSuggestions: true,
    priority: 10,
  },
};

export const SCHEDULE_MINUTES: Record<ScheduleCode, number> = {
  daily: 24 * 60,
  hourly: 60,
  every_15_minutes: 15,
};

export type SubscriptionAccess = {
  plan: PlanCode;
  status: "active" | "past_due" | "canceled";
  effectivePlan: PlanCode;
};

export class PlanLimitError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "PlanLimitError";
  }
}

export function isPlanCode(value: unknown): value is PlanCode {
  return value === "free" || value === "pro" || value === "business";
}

export function isScheduleCode(value: unknown): value is ScheduleCode {
  return value === "daily" || value === "hourly" || value === "every_15_minutes";
}

export async function getSubscriptionAccess(userId: string): Promise<SubscriptionAccess> {
  await db.query(
    `INSERT INTO subscriptions (user_id, plan, status)
     VALUES (?, 'free', 'active')
     ON CONFLICT (user_id) DO NOTHING`,
    [userId],
  );
  const [rows] = await db.query<{
    plan: PlanCode;
    status: SubscriptionAccess["status"];
  }[]>(
    "SELECT plan, status FROM subscriptions WHERE user_id = ?",
    [userId],
  );
  const row = rows[0] ?? { plan: "free" as const, status: "active" as const };
  return {
    ...row,
    effectivePlan: row.status === "active" ? row.plan : "free",
  };
}

export async function enforceWebsiteAllowance(
  userId: string,
  schedule: ScheduleCode,
  existingWebsiteId?: string,
  client?: PoolClient,
): Promise<SubscriptionAccess> {
  let access: SubscriptionAccess;
  if (client) {
    await client.query(
      `INSERT INTO subscriptions (user_id, plan, status)
       VALUES ($1, 'free', 'active')
       ON CONFLICT (user_id) DO NOTHING`,
      [userId],
    );
    const subscription = await client.query<{ plan: PlanCode; status: SubscriptionAccess["status"] }>(
      "SELECT plan, status FROM subscriptions WHERE user_id = $1 FOR UPDATE",
      [userId],
    );
    const row = subscription.rows[0] ?? { plan: "free" as const, status: "active" as const };
    access = {
      ...row,
      effectivePlan: row.status === "active" ? row.plan : "free",
    };
  } else {
    access = await getSubscriptionAccess(userId);
  }

  const plan = PLANS[access.effectivePlan];
  if (SCHEDULE_MINUTES[schedule] < SCHEDULE_MINUTES[plan.shortestSchedule]) {
    throw new PlanLimitError(
      `${plan.label} supports schedules no more frequent than ${plan.shortestSchedule.replaceAll("_", " ")}.`,
    );
  }

  if (plan.websiteLimit !== null) {
    let websiteCount: string | undefined;
    if (client) {
      const result = await client.query<{ count: string }>(
        `SELECT COUNT(*) AS count
         FROM websites
         WHERE user_id = $1 AND paused = FALSE
           AND ($2::bigint IS NULL OR website_id <> $2::bigint)`,
        [userId, existingWebsiteId ?? null],
      );
      websiteCount = result.rows[0]?.count;
    } else {
      const [rows] = await db.query<{ count: string }[]>(
        `SELECT COUNT(*) AS count
         FROM websites
         WHERE user_id = ? AND paused = FALSE
           AND (?::bigint IS NULL OR website_id <> ?::bigint)`,
        [userId, existingWebsiteId ?? null, existingWebsiteId ?? null],
      );
      websiteCount = rows[0]?.count;
    }
    if (Number(websiteCount ?? 0) >= plan.websiteLimit) {
      throw new PlanLimitError(
        `${plan.label} allows up to ${plan.websiteLimit} active website${plan.websiteLimit === 1 ? "" : "s"}.`,
      );
    }
  }

  return access;
}
