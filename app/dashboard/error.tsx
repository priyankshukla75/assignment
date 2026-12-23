"use client";

export default function DashboardError({ reset }: { error: Error; reset: () => void }) {
  return (
    <main className="mx-auto max-w-3xl px-4 py-12">
      <h1 className="text-xl font-semibold text-red-800">Dashboard data could not be loaded</h1>
      <p className="mt-2 text-sm text-slate-600">Try again. If the problem continues, check the database connection.</p>
      <button onClick={reset} className="mt-4 rounded-lg bg-[#0B1C3D] px-4 py-2 text-sm font-medium text-white">Retry</button>
    </main>
  );
}
