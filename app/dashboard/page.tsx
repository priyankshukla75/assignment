import { redirect } from "next/navigation";
import { getSession } from "@/lib/session";

export default async function DashboardPage() {
  const session = await getSession();
  if (!session) redirect("/login");

  return (
    <main className="flex min-h-screen items-center justify-center bg-slate-50 px-4">
      <section className="w-full max-w-xl rounded-2xl border border-slate-200 bg-white p-10 text-center shadow-sm">
        <h1 className="text-3xl font-semibold tracking-tight text-[#0B1C3D]">
          Welcome{session.name ? `, ${session.name}` : ""}!
        </h1>
        <p className="mt-3 text-slate-600">You’re signed in to your dashboard.</p>
      </section>
    </main>
  );
}
