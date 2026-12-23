"use server"

// app/actions/session.ts
import { getSession, SessionPayload } from "@/lib/session";

export async function fetchSession(): Promise<SessionPayload | null> {
  return await getSession();
}
