import { redirect } from "next/navigation";
import { AuthenticatedShell } from "@/components/dashboard/AuthenticatedShell";
import { AdminUserTable, type AdminUser } from "@/components/admin/AdminUserTable";
import { db } from "@/lib/db";
import { getSession } from "@/lib/session";

export default async function AdminPage() {
  const session = await getSession();
  if (!session) redirect("/login");
  if (session.role !== "admin") redirect("/dashboard");

  const [users] = await db.query<AdminUser[]>(
    `SELECT u.user_id, u.name, u.email, u.role, u.disabled, u.created_at,
            COALESCE(s.plan, 'free') AS plan
     FROM users u
     LEFT JOIN subscriptions s ON s.user_id = u.user_id
     ORDER BY u.created_at DESC`,
  );

  return (
    <AuthenticatedShell session={session}>
      <h1 className="text-3xl font-semibold text-[#0B1C3D]">Admin panel</h1>
      <p className="mb-6 mt-2 text-slate-600">Review accounts and disable access when necessary.</p>
      <AdminUserTable initialUsers={users} />
    </AuthenticatedShell>
  );
}
