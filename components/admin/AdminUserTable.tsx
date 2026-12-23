"use client";

import { useState } from "react";

export type AdminUser = {
  user_id: string;
  name: string;
  email: string;
  role: "user" | "admin";
  disabled: boolean;
  plan: string;
  created_at: Date | string;
};

export function AdminUserTable({ initialUsers }: { initialUsers: AdminUser[] }) {
  const [users, setUsers] = useState(initialUsers);
  const [workingId, setWorkingId] = useState<string | null>(null);
  const [error, setError] = useState("");

  async function toggle(user: AdminUser) {
    const disabled = !user.disabled;
    setError("");
    setUsers((current) => current.map((item) => item.user_id === user.user_id ? { ...item, disabled } : item));
    setWorkingId(user.user_id);
    try {
      const response = await fetch("/api/admin/users", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ userId: user.user_id, disabled }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error ?? "Could not update the account.");
    } catch (reason) {
      setUsers((current) => current.map((item) => item.user_id === user.user_id ? user : item));
      setError(reason instanceof Error ? reason.message : "Could not update the account.");
    } finally {
      setWorkingId(null);
    }
  }

  if (!users.length) return <p className="rounded-xl border border-dashed border-slate-300 bg-white p-8 text-center text-slate-600">No accounts found.</p>;

  return (
    <div>
      {error && <p role="alert" className="mb-4 rounded-lg bg-red-50 p-3 text-sm text-red-700">{error}</p>}
      <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
        <table className="w-full min-w-[640px] text-left text-sm">
          <thead className="bg-slate-50 text-slate-600">
            <tr>
              <th className="p-3 font-medium">Account</th>
              <th className="p-3 font-medium">Role</th>
              <th className="p-3 font-medium">Plan</th>
              <th className="p-3 font-medium">Status</th>
              <th className="p-3 font-medium">Action</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {users.map((user) => (
              <tr key={user.user_id}>
                <td className="p-3">
                  <p className="font-medium text-[#0B1C3D]">{user.name}</p>
                  <p className="text-xs text-slate-500">{user.email}</p>
                </td>
                <td className="p-3 capitalize">{user.role}</td>
                <td className="p-3 capitalize">{user.plan}</td>
                <td className="p-3">{user.disabled ? "Disabled" : "Active"}</td>
                <td className="p-3">
                  <button type="button" disabled={workingId === user.user_id || user.role === "admin"}
                    onClick={() => void toggle(user)}
                    className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-medium disabled:opacity-50">
                    {workingId === user.user_id ? "Saving..." : user.disabled ? "Enable" : "Disable"}
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
