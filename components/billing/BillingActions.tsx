"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import type { PlanCode } from "@/lib/billing/plans";

export function BillingActions({
  currentPlan,
  status,
}: {
  currentPlan: PlanCode;
  status: string;
}) {
  const router = useRouter();
  const [pendingPlan, setPendingPlan] = useState<PlanCode | "cancel" | null>(null);
  const [error, setError] = useState("");

  async function choosePlan(plan: PlanCode) {
    setPendingPlan(plan);
    setError("");
    try {
      const response = await fetch("/api/billing/checkout", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ plan }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error ?? "Could not start checkout.");
      router.push(result.checkoutUrl);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Could not start checkout.");
      setPendingPlan(null);
    }
  }

  async function cancelPlan() {
    setPendingPlan("cancel");
    setError("");
    try {
      const response = await fetch("/api/billing/cancel", { method: "POST" });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error ?? "Could not cancel the plan.");
      router.refresh();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Could not cancel the plan.");
    } finally {
      setPendingPlan(null);
    }
  }

  return (
    <div className="space-y-4">
      <div className="grid gap-4 md:grid-cols-3">
        {(["free", "pro", "business"] as const).map((plan) => (
          <article key={plan} className="rounded-xl border border-slate-200 bg-white p-5">
            <h2 className="text-xl font-semibold capitalize text-[#0B1C3D]">{plan}</h2>
            <p className="mt-2 text-sm text-slate-600">
              {plan === "free" ? "1 website · daily audits · report only" :
                plan === "pro" ? "10 websites · hourly audits · AI suggestions" :
                  "Unlimited websites · 15-minute audits · AI + priority jobs"}
            </p>
            {plan !== "free" && (
              <button
                type="button"
                disabled={pendingPlan !== null || (currentPlan === plan && status === "active")}
                onClick={() => choosePlan(plan)}
                className="mt-5 w-full rounded-lg bg-[#0B1C3D] px-4 py-2 text-sm font-medium text-white disabled:opacity-50"
              >
                {pendingPlan === plan ? "Opening checkout..." :
                  currentPlan === plan && status === "active" ? "Current plan" : `Choose ${plan}`}
              </button>
            )}
            {plan === "free" && currentPlan === "free" && (
              <p className="mt-5 text-sm font-medium text-emerald-700">Current plan</p>
            )}
          </article>
        ))}
      </div>
      {currentPlan !== "free" && status === "active" && (
        <button type="button" disabled={pendingPlan !== null} onClick={cancelPlan}
          className="rounded-lg border border-red-300 px-4 py-2 text-sm font-medium text-red-700 disabled:opacity-50">
          {pendingPlan === "cancel" ? "Cancelling..." : "Cancel subscription"}
        </button>
      )}
      {error && <p role="alert" className="text-sm text-red-600">{error}</p>}
    </div>
  );
}

export function MockCheckoutForm({ checkoutRef }: { checkoutRef: string }) {
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");

  async function pay() {
    setPending(true);
    setError("");
    try {
      const response = await fetch("/api/billing/mock-pay", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ checkoutRef }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error ?? "Payment could not be completed.");
      router.replace("/billing?payment=success");
      router.refresh();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Payment could not be completed.");
    } finally {
      setPending(false);
    }
  }

  return (
    <div className="space-y-4">
      <p className="rounded-lg bg-amber-50 p-4 text-sm text-amber-900">
        This is a mock checkout. No real payment method or money is used.
      </p>
      <button onClick={pay} disabled={pending}
        className="w-full rounded-lg bg-[#0B1C3D] px-4 py-3 font-medium text-white disabled:opacity-50">
        {pending ? "Completing..." : "Pay (test mode)"}
      </button>
      {error && <p role="alert" className="text-sm text-red-600">{error}</p>}
    </div>
  );
}
