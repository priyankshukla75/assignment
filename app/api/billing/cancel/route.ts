import { randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import { getSession } from "@/lib/session";
import { applyBillingEvent } from "@/lib/billing/service";

export async function POST() {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Authentication required." }, { status: 401 });

  try {
    await applyBillingEvent({
      eventId: `mock-cancel:${randomUUID()}`,
      eventType: "subscription_cancelled",
      userId: session.userId,
      payload: { provider: "mock", requestedBy: "user" },
    });
    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("Subscription cancellation failed:", error);
    return NextResponse.json({ error: "Could not cancel the subscription." }, { status: 500 });
  }
}
