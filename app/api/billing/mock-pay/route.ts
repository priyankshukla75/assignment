import { NextResponse } from "next/server";
import { applyBillingEvent } from "@/lib/billing/service";
import { verifyMockCheckout } from "@/lib/billing/provider";
import { getSession } from "@/lib/session";

export async function POST(request: Request) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Authentication required." }, { status: 401 });

  try {
    const body = await request.json();
    const checkoutRef = typeof body.checkoutRef === "string" ? body.checkoutRef : "";
    const checkout = await verifyMockCheckout(checkoutRef, session.userId);
    if (!checkout) {
      return NextResponse.json({ error: "Checkout link is invalid or expired." }, { status: 400 });
    }

    const applied = await applyBillingEvent({
      eventId: checkout.eventId,
      eventType: "payment_succeeded",
      userId: checkout.userId,
      plan: checkout.plan,
      payload: { provider: "mock", checkout: true },
    });
    return NextResponse.json({ success: true, duplicate: !applied });
  } catch (error) {
    console.error("Mock payment failed:", error);
    return NextResponse.json({ error: "Mock payment could not be completed." }, { status: 500 });
  }
}
