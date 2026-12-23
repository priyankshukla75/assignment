"use server";

import { jwtVerify, SignJWT } from "jose";
import { cookies } from "next/headers";

const SECRET = process.env.JWT_SECRET || "super_secret_key";
const secretKey = new TextEncoder().encode(SECRET);

export type SessionPayload = {
  userId: string;
  name: string;
  email: string;
  role: string;
};

/* Encrypt Token */
export async function encrypt(payload: SessionPayload) {
  return await new SignJWT(payload)
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt()
    .setExpirationTime("7d")
    .sign(secretKey);
}

/* Decrypt Token */
export async function decrypt(token: string) {
  try {
    const { payload } = await jwtVerify(token, secretKey);
    return payload as SessionPayload;
  } catch (error) {
    console.log("Invalid Token:", error);
    return null;
  }
}

/* Create Session */
export async function createSession(payload: SessionPayload) {
  const token = await encrypt(payload);

  const cookieStore = await cookies();

  cookieStore.set("session", token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 60 * 60 * 24 * 7,
  });

  return token;
}

/* Get Session */
export async function getSession() {
  const cookieStore = await cookies();
  const token = cookieStore.get("session")?.value;

  if (!token) return null;

  return await decrypt(token);
}

/* Delete Session */
export async function deleteSession() {
  const cookieStore = await cookies();
  cookieStore.delete("session");
}
