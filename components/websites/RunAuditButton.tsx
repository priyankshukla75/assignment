"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

export function RunAuditButton({ websiteId, disabled }: { websiteId: string; disabled: boolean }) {
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");

  async function run() {
    setPending(true);
    setError("");
    try {
      const response = await fetch(`/api/websites/${websiteId}/runs`, {
        method: "POST",
        headers: { "Idempotency-Key": crypto.randomUUID() },
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error ?? "Could not queue an audit.");
      router.refresh();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Could not queue an audit.");
    } finally {
      setPending(false);
    }
  }

  return (
    <div>
      <button type="button" disabled={pending || disabled} onClick={() => void run()}
        className="rounded-lg bg-[#0B1C3D] px-4 py-2 text-sm font-medium text-white disabled:opacity-50">
        {pending ? "Queueing..." : "Run audit"}
      </button>
      {error && <p role="alert" className="mt-2 text-sm text-red-600">{error}</p>}
    </div>
  );
}
