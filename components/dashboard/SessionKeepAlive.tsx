"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";

const REFRESH_INTERVAL_MS = 10 * 60 * 1000;
let refreshInFlight: Promise<Response> | null = null;
let lastSuccessfulRefresh = 0;

function refreshSession() {
  if (!refreshInFlight) {
    refreshInFlight = fetch("/api/auth/refresh", { method: "POST" })
      .then((response) => {
        if (response.ok) lastSuccessfulRefresh = Date.now();
        return response;
      })
      .finally(() => {
        refreshInFlight = null;
      });
  }
  return refreshInFlight;
}

export function SessionKeepAlive() {
  const router = useRouter();

  useEffect(() => {
    let active = true;
    if (lastSuccessfulRefresh === 0) lastSuccessfulRefresh = Date.now();

    const refreshIfNeeded = async () => {
      if (Date.now() - lastSuccessfulRefresh < REFRESH_INTERVAL_MS) return;
      try {
        const response = await refreshSession();
        if (active && response.status === 401) router.replace("/login");
      } catch {
        return;
      }
    };

    const timer = window.setInterval(() => void refreshIfNeeded(), 60 * 1000);
    document.addEventListener("visibilitychange", refreshIfNeeded);
    return () => {
      active = false;
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", refreshIfNeeded);
    };
  }, [router]);

  return null;
}
