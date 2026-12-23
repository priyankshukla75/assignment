import Link from "next/link";
import { redirect } from "next/navigation";
import { getSession } from "@/lib/session";
import { MockCheckoutForm } from "@/components/billing/BillingActions";

export default async function MockCheckoutPage({
  searchParams,
}: {
  searchParams: Promise<{ ref?: string }>;
}) {
  const session = await getSession();
  if (!session) redirect("/login");
  const { ref = "" } = await searchParams;

  return (
    <main className="flex min-h-screen items-center justify-center bg-slate-50 px-4 py-10">
      <section className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-7 shadow-xl">
        <Link href="/billing" className="text-sm text-[#0B1C3D] underline">← Back to billing</Link>
        <h1 className="mt-5 text-2xl font-semibold text-[#0B1C3D]">Test checkout</h1>
        <p className="mb-6 mt-2 text-sm text-slate-600">Signed in as {session.email}.</p>
        {ref
          ? <MockCheckoutForm checkoutRef={ref} />
          : <p role="alert" className="text-sm text-red-600">Checkout link is missing. Return to billing and try again.</p>}
      </section>
    </main>
  );
}
