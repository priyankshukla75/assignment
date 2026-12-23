import { createHmac, randomUUID, timingSafeEqual } from "node:crypto";
import { SignJWT, jwtVerify } from "jose";
import type { BillingEvent, BillingEventType } from "@/lib/billing/service";
import type { PlanCode } from "@/lib/billing/plans";

export interface BillingProvider {
  createCheckout(userId: string, plan: PlanCode): Promise<{ checkoutUrl: string }>;
  verifyWebhook(body: string, signature: string): BillingEvent;
}

function getBillingSecret() {
  const secret = process.env.BILLING_WEBHOOK_SECRET ?? process.env.JWT_SECRET;
  if (!secret || secret.length < 32) {
    throw new Error("Configure BILLING_WEBHOOK_SECRET with at least 32 characters.");
  }
  return new TextEncoder().encode(secret);
}

function isBillingEventType(value: unknown): value is BillingEventType {
  return value === "payment_succeeded" ||
    value === "plan_changed" ||
    value === "subscription_cancelled" ||
    value === "payment_failed";
}

export const mockBillingProvider: BillingProvider = {
  async createCheckout(userId, plan) {
    const checkoutRef = await new SignJWT({ userId, plan })
      .setProtectedHeader({ alg: "HS256" })
      .setIssuedAt()
      .setJti(randomUUID())
      .setExpirationTime("10m")
      .sign(getBillingSecret());
    return { checkoutUrl: `/billing/checkout?ref=${encodeURIComponent(checkoutRef)}` };
  },

  verifyWebhook(body, signature) {
    const expected = createHmac("sha256", getBillingSecret()).update(body).digest();
    let received: Buffer;
    try {
      received = Buffer.from(signature, "hex");
    } catch {
      throw new Error("Invalid webhook signature.");
    }
    if (received.length !== expected.length || !timingSafeEqual(received, expected)) {
      throw new Error("Invalid webhook signature.");
    }

    const event = JSON.parse(body) as Partial<BillingEvent>;
    if (
      typeof event.eventId !== "string" ||
      typeof event.userId !== "string" ||
      !isBillingEventType(event.eventType)
    ) {
      throw new Error("Invalid billing webhook payload.");
    }
    if (
      (event.eventType === "payment_succeeded" || event.eventType === "plan_changed") &&
      event.plan !== "free" && event.plan !== "pro" && event.plan !== "business"
    ) {
      throw new Error("Billing webhook is missing a valid plan.");
    }
    return event as BillingEvent;
  },
};

export async function verifyMockCheckout(
  checkoutRef: string,
  userId: string,
): Promise<{ eventId: string; userId: string; plan: PlanCode } | null> {
  try {
    const { payload } = await jwtVerify(checkoutRef, getBillingSecret(), { algorithms: ["HS256"] });
    if (
      payload.userId !== userId ||
      typeof payload.jti !== "string" ||
      (payload.plan !== "free" && payload.plan !== "pro" && payload.plan !== "business")
    ) return null;
    return {
      eventId: `mock-checkout:${payload.jti}`,
      userId,
      plan: payload.plan,
    };
  } catch {
    return null;
  }
}
