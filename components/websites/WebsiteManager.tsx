"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import type { PlanCode, ScheduleCode } from "@/lib/billing/plans";

export type WebsiteItem = {
  website_id: string;
  name: string;
  url: string;
  schedule: ScheduleCode;
  enabled: boolean;
  paused: boolean;
  latest_run_status: string | null;
  overall_score: string | null;
  latest_run_at: string | Date | null;
};

const scheduleLabel: Record<ScheduleCode, string> = {
  daily: "Daily",
  hourly: "Hourly",
  every_15_minutes: "Every 15 minutes",
};

export function WebsiteManager({
  initialWebsites,
  plan,
}: {
  initialWebsites: WebsiteItem[];
  plan: PlanCode;
}) {
  const router = useRouter();
  const [websites, setWebsites] = useState(initialWebsites);
  const [pending, setPending] = useState(false);
  const [workingId, setWorkingId] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  useEffect(() => {
    setWebsites(initialWebsites);
  }, [initialWebsites]);

  const allowedSchedules = plan === "business"
    ? ["daily", "hourly", "every_15_minutes"] as const
    : plan === "pro"
      ? ["daily", "hourly"] as const
      : ["daily"] as const;

  async function addWebsite(formData: FormData) {
    const optimisticId = `pending-${Date.now()}`;
    const optimistic: WebsiteItem = {
      website_id: optimisticId,
      name: String(formData.get("name") ?? "") || String(formData.get("url") ?? ""),
      url: String(formData.get("url") ?? ""),
      schedule: String(formData.get("schedule") ?? "daily") as ScheduleCode,
      enabled: true,
      paused: false,
      latest_run_status: "queued",
      overall_score: null,
      latest_run_at: null,
    };
    setPending(true);
    setError("");
    setMessage("");
    setWebsites((current) => [optimistic, ...current]);
    try {
      const response = await fetch("/api/websites", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: formData.get("name"),
          url: formData.get("url"),
          schedule: formData.get("schedule"),
        }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error ?? "Could not add the website.");
      setMessage(result.message);
      router.refresh();
    } catch (reason) {
      setWebsites((current) => current.filter((website) => website.website_id !== optimisticId));
      setError(reason instanceof Error ? reason.message : "Could not add the website.");
    } finally {
      setPending(false);
    }
  }

  async function toggleWebsite(website: WebsiteItem) {
    const updatedEnabled = !website.enabled;
    setError("");
    setWebsites((current) => current.map((item) => item.website_id === website.website_id
      ? { ...item, enabled: updatedEnabled }
      : item));
    setWorkingId(website.website_id);
    try {
      const response = await fetch(`/api/websites/${website.website_id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ enabled: updatedEnabled }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error ?? "Could not update the website.");
    } catch (reason) {
      setWebsites((current) => current.map((item) => item.website_id === website.website_id
        ? { ...item, enabled: website.enabled }
        : item));
      setError(reason instanceof Error ? reason.message : "Could not update the website.");
    } finally {
      setWorkingId(null);
    }
  }

  async function editWebsite(website: WebsiteItem, formData: FormData) {
    const updated = {
      ...website,
      name: String(formData.get("name") ?? "").trim(),
      url: String(formData.get("url") ?? "").trim(),
      schedule: String(formData.get("schedule") ?? website.schedule) as ScheduleCode,
    };
    setError("");
    setMessage("");
    setWebsites((current) => current.map((item) => item.website_id === website.website_id ? updated : item));
    setWorkingId(website.website_id);
    try {
      const response = await fetch(`/api/websites/${website.website_id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(updated),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error ?? "Could not update the website.");
      setMessage(result.message);
      router.refresh();
    } catch (reason) {
      setWebsites((current) => current.map((item) => item.website_id === website.website_id ? website : item));
      setError(reason instanceof Error ? reason.message : "Could not update the website.");
    } finally {
      setWorkingId(null);
    }
  }

  async function runAudit(website: WebsiteItem) {
    setError("");
    setMessage("");
    setWorkingId(website.website_id);
    try {
      const response = await fetch(`/api/websites/${website.website_id}/runs`, {
        method: "POST",
        headers: { "Idempotency-Key": crypto.randomUUID() },
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error ?? "Could not queue an audit.");
      setMessage("Audit queued. Refresh this page or open the website report to follow its status.");
      router.refresh();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Could not queue an audit.");
    } finally {
      setWorkingId(null);
    }
  }

  async function deleteWebsite(website: WebsiteItem) {
    setError("");
    setWebsites((current) => current.filter((item) => item.website_id !== website.website_id));
    setWorkingId(website.website_id);
    try {
      const response = await fetch(`/api/websites/${website.website_id}`, { method: "DELETE" });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error ?? "Could not delete the website.");
      setMessage("Website removed.");
    } catch (reason) {
      setWebsites((current) => [website, ...current]);
      setError(reason instanceof Error ? reason.message : "Could not delete the website.");
    } finally {
      setWorkingId(null);
    }
  }

  return (
    <div className="space-y-8">
      <form action={addWebsite} className="grid gap-4 rounded-2xl border border-slate-200 bg-white p-5 sm:grid-cols-2">
        <div className="sm:col-span-2">
          <h2 className="text-lg font-semibold text-[#0B1C3D]">Add a public website</h2>
          <p className="mt-1 text-sm text-slate-600">We verify the domain and make a small, read-only homepage request before saving it.</p>
        </div>
        <label className="flex flex-col gap-1 text-sm font-medium">
          Website name (optional)
          <input name="name" maxLength={120} className="rounded-lg border border-slate-300 p-3 font-normal" placeholder="My site" />
        </label>
        <label className="flex flex-col gap-1 text-sm font-medium">
          URL
          <input name="url" type="url" required placeholder="https://example.com" className="rounded-lg border border-slate-300 p-3 font-normal" />
        </label>
        <label className="flex flex-col gap-1 text-sm font-medium sm:max-w-xs">
          Audit schedule
          <select name="schedule" className="rounded-lg border border-slate-300 p-3 font-normal">
            {allowedSchedules.map((schedule) => <option key={schedule} value={schedule}>{scheduleLabel[schedule]}</option>)}
          </select>
        </label>
        <div className="flex items-end">
          <button disabled={pending} className="rounded-lg bg-[#0B1C3D] px-5 py-3 font-medium text-white disabled:opacity-50">
            {pending ? "Checking and adding..." : "Add website"}
          </button>
        </div>
      </form>

      {message && <p role="status" className="rounded-lg bg-emerald-50 p-3 text-sm text-emerald-800">{message}</p>}
      {error && <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-700">{error}</p>}

      {websites.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-10 text-center">
          <h2 className="font-semibold text-[#0B1C3D]">No websites yet</h2>
          <p className="mt-2 text-sm text-slate-600">Add a public site to queue its first audit.</p>
        </div>
      ) : (
        <ul className="grid gap-4 md:grid-cols-2">
          {websites.map((website) => (
            <li key={website.website_id} className="rounded-2xl border border-slate-200 bg-white p-5">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <Link href={`/websites/${website.website_id}`} className="break-words text-lg font-semibold text-[#0B1C3D] hover:underline">
                    {website.name}
                  </Link>
                  <p className="mt-1 break-all text-sm text-slate-500">{website.url}</p>
                </div>
                <span className={`shrink-0 rounded-full px-2.5 py-1 text-xs font-medium ${website.paused ? "bg-amber-100 text-amber-800" : website.enabled ? "bg-emerald-100 text-emerald-800" : "bg-slate-100 text-slate-600"}`}>
                  {website.paused ? "Plan paused" : website.enabled ? "Enabled" : "Disabled"}
                </span>
              </div>
              <div className="mt-4 flex flex-wrap gap-x-4 gap-y-1 text-sm text-slate-600">
                <span>{scheduleLabel[website.schedule]}</span>
                <span>Latest run: {website.latest_run_status ?? "none"}</span>
                {website.overall_score && <span>Score: {website.overall_score}/100</span>}
              </div>
              <div className="mt-5 flex flex-wrap gap-2">
                <button type="button" disabled={workingId === website.website_id || website.paused} onClick={() => void runAudit(website)}
                  className="rounded-lg bg-[#0B1C3D] px-3 py-2 text-sm font-medium text-white disabled:opacity-50">
                  {workingId === website.website_id ? "Working..." : "Run audit"}
                </button>
                <button type="button" disabled={workingId === website.website_id || website.paused} onClick={() => void toggleWebsite(website)}
                  className="rounded-lg border border-slate-300 px-3 py-2 text-sm font-medium text-slate-700 disabled:opacity-50">
                  {website.enabled ? "Disable schedule" : "Enable schedule"}
                </button>
                <button type="button" disabled={workingId === website.website_id} onClick={() => void deleteWebsite(website)}
                  className="rounded-lg border border-red-200 px-3 py-2 text-sm font-medium text-red-700 disabled:opacity-50">
                  Remove
                </button>
              </div>
              <details className="mt-4 border-t border-slate-100 pt-3">
                <summary className="cursor-pointer text-sm font-medium text-[#0B1C3D]">Edit website</summary>
                <form action={(formData) => editWebsite(website, formData)} className="mt-3 grid gap-3">
                  <label className="flex flex-col gap-1 text-xs font-medium">
                    Name
                    <input name="name" required maxLength={120} defaultValue={website.name} className="rounded-lg border border-slate-300 p-2 text-sm font-normal" />
                  </label>
                  <label className="flex flex-col gap-1 text-xs font-medium">
                    URL
                    <input name="url" type="url" required defaultValue={website.url} className="rounded-lg border border-slate-300 p-2 text-sm font-normal" />
                  </label>
                  <label className="flex flex-col gap-1 text-xs font-medium">
                    Schedule
                    <select name="schedule" defaultValue={website.schedule} className="rounded-lg border border-slate-300 p-2 text-sm font-normal">
                      {allowedSchedules.map((schedule) => <option key={schedule} value={schedule}>{scheduleLabel[schedule]}</option>)}
                    </select>
                  </label>
                  <button disabled={workingId === website.website_id} className="justify-self-start rounded-lg border border-slate-300 px-3 py-2 text-sm font-medium disabled:opacity-50">
                    Save changes
                  </button>
                </form>
              </details>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
