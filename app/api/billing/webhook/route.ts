import { NextResponse } from "next/server";
import { applyBillingEvent } from "@/lib/billing/service";
import { mockBillingProvider } from "@/lib/billing/provider";

export async function POST(request: Request) {
  const contentLength = Number(request.headers.get("content-length") ?? 0);
  if (contentLength > 64 * 1024) {
    return NextResponse.json({ error: "Webhook payload is too large." }, { status: 413 });
  }
  const body = await request.text();
  if (body.length > 64 * 1024) {
    return NextResponse.json({ error: "Webhook payload is too large." }, { status: 413 });
  }
  const signature = request.headers.get("x-mock-signature") ?? "";

  try {
    const event = mockBillingProvider.verifyWebhook(body, signature);
    const applied = await applyBillingEvent(event);
    return NextResponse.json({ received: true, duplicate: !applied });
  } catch (error) {
    console.error("Billing webhook rejected:", error);
    return NextResponse.json({ error: "Invalid billing webhook." }, { status: 400 });
  }
}
