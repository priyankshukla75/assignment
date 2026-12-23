"use client";

import Link from "next/link";
import { useState } from "react";

export function ForgotPasswordForm() {
  const [message, setMessage] = useState("");
  const [resetUrl, setResetUrl] = useState("");
  const [pending, setPending] = useState(false);

  async function submit(formData: FormData) {
    setPending(true);
    setMessage("");
    setResetUrl("");
    try {
      const response = await fetch("/api/auth/forgot-password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: formData.get("email") }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error ?? "Could not request a reset.");
      setMessage(result.message);
      setResetUrl(result.debugResetUrl ?? "");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Could not request a reset.");
    } finally {
      setPending(false);
    }
  }

  return (
    <form action={submit} className="flex flex-col gap-4">
      <label htmlFor="email" className="text-sm font-medium">Email</label>
      <input id="email" name="email" type="email" autoComplete="email" required
        className="rounded-lg border border-slate-300 p-3" />
      <button disabled={pending} className="rounded-lg bg-[#0B1C3D] px-4 py-3 font-medium text-white disabled:opacity-60">
        {pending ? "Requesting..." : "Send reset link"}
      </button>
      {message && <p role="status" className="text-sm text-slate-700">{message}</p>}
      {resetUrl && (
        <p className="break-all rounded-lg bg-amber-50 p-3 text-sm text-amber-900">
          Development email preview: <Link className="underline" href={resetUrl}>{resetUrl}</Link>
        </p>
      )}
      <Link href="/login" className="text-center text-sm underline">Back to sign in</Link>
    </form>
  );
}

export function ResetPasswordForm({ token }: { token: string }) {
  const [message, setMessage] = useState("");
  const [success, setSuccess] = useState(false);
  const [pending, setPending] = useState(false);

  async function submit(formData: FormData) {
    setPending(true);
    setMessage("");
    try {
      const response = await fetch("/api/auth/reset-password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token, password: formData.get("password") }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error ?? "Could not reset the password.");
      setSuccess(true);
      setMessage(result.message);
    } catch (error) {
      setSuccess(false);
      setMessage(error instanceof Error ? error.message : "Could not reset the password.");
    } finally {
      setPending(false);
    }
  }

  if (!token) return <p role="alert" className="text-sm text-red-600">Reset token is missing.</p>;

  return (
    <form action={submit} className="flex flex-col gap-4">
      <label htmlFor="password" className="text-sm font-medium">New password</label>
      <input id="password" name="password" type="password" minLength={12}
        autoComplete="new-password" required className="rounded-lg border border-slate-300 p-3" />
      <button disabled={pending} className="rounded-lg bg-[#0B1C3D] px-4 py-3 font-medium text-white disabled:opacity-60">
        {pending ? "Updating..." : "Update password"}
      </button>
      {message && <p role={success ? "status" : "alert"} className={success ? "text-sm text-green-700" : "text-sm text-red-600"}>{message}</p>}
      {success && <Link href="/login" className="text-center text-sm underline">Sign in</Link>}
    </form>
  );
}
