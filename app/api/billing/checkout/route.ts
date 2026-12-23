import { NextResponse } from "next/server";
import { getSession } from "@/lib/session";
import { isPlanCode, type PlanCode } from "@/lib/billing/plans";
import { mockBillingProvider } from "@/lib/billing/provider";

export async function POST(request: Request) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Authentication required." }, { status: 401 });

  try {
    const body = await request.json();
    const plan = body.plan;
    if (!isPlanCode(plan) || plan === "free") {
      return NextResponse.json({ error: "Choose a paid plan." }, { status: 400 });
    }

    const checkout = await mockBillingProvider.createCheckout(session.userId, plan as PlanCode);
    return NextResponse.json(checkout);
  } catch (error) {
    console.error("Could not start mock checkout:", error);
    return NextResponse.json({ error: "Could not start checkout." }, { status: 500 });
  }
}
