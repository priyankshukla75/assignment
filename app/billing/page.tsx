import Link from "next/link";
import { redirect } from "next/navigation";
import { getSession } from "@/lib/session";
import { getSubscriptionAccess } from "@/lib/billing/plans";
import { BillingActions } from "@/components/billing/BillingActions";

export default async function BillingPage({
  searchParams,
}: {
  searchParams: Promise<{ payment?: string }>;
}) {
  const session = await getSession();
  if (!session) redirect("/login");
  const subscription = await getSubscriptionAccess(session.userId);
  const { payment } = await searchParams;

  return (
    <main className="min-h-screen bg-slate-50 px-4 py-8 sm:px-6">
      <div className="mx-auto max-w-5xl">
        <nav className="mb-8 flex justify-between">
          <Link href="/dashboard" className="font-semibold text-[#0B1C3D]">← Dashboard</Link>
          <Link href="/websites" className="text-sm underline">Websites</Link>
        </nav>
        <h1 className="text-3xl font-semibold text-[#0B1C3D]">Plans & billing</h1>
        {payment === "success" && <p role="status" className="mt-4 rounded-lg bg-emerald-50 p-3 text-emerald-800">Mock payment completed. Your plan is active.</p>}
        <p className="mt-3 text-slate-600">
          Current plan: <strong className="capitalize">{subscription.effectivePlan}</strong>
          {subscription.status !== "active" && ` (${subscription.status.replace("_", " ")})`}
        </p>
        <section className="mt-6">
          <BillingActions currentPlan={subscription.effectivePlan} status={subscription.status} />
        </section>
        <p className="mt-8 text-sm text-slate-500">
          Payments are simulated in this assessment build; no real payment method or money is used.
        </p>
      </div>
    </main>
  );
}
