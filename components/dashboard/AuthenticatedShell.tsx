import Link from "next/link";
import type { ReactNode } from "react";
import { logout } from "@/app/actions/auth/logout";
import type { SessionPayload } from "@/lib/session";
import { SessionKeepAlive } from "@/components/dashboard/SessionKeepAlive";

export function AuthenticatedShell({
  session,
  children,
}: {
  session: SessionPayload;
  children: ReactNode;
}) {
  return (
    <div className="min-h-screen bg-slate-50">
      <SessionKeepAlive />
      <header className="border-b border-slate-200 bg-white">
        <nav aria-label="Main navigation" className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-4 py-4 sm:px-6">
          <Link href="/dashboard" className="shrink-0 text-lg font-semibold tracking-tight text-[#0B1C3D]">
            Site Audit
          </Link>
          <div className="flex items-center gap-3 text-sm sm:gap-5">
            <Link href="/websites" className="text-slate-700 hover:text-[#0B1C3D]">Websites</Link>
            <Link href="/billing" className="text-slate-700 hover:text-[#0B1C3D]">Billing</Link>
            {session.role === "admin" && <Link href="/admin" className="text-slate-700 hover:text-[#0B1C3D]">Admin</Link>}
            <form action={logout}>
              <button type="submit" className="rounded-lg border border-[#0B1C3D] px-3 py-2 font-medium text-[#0B1C3D] hover:bg-[#0B1C3D] hover:text-white">
                Logout
              </button>
            </form>
          </div>
        </nav>
      </header>
      <main className="mx-auto max-w-6xl px-4 py-8 sm:px-6">{children}</main>
    </div>
  );
}
