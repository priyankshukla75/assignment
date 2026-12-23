import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { deleteSession, rotateRefreshToken, setRotatedSessionCookies } from "@/lib/session";

export async function POST() {
  const cookieStore = await cookies();
  const refreshToken = cookieStore.get("audit_refresh")?.value;
  if (!refreshToken) {
    return NextResponse.json({ error: "Authentication required." }, { status: 401 });
  }

  try {
    const result = await rotateRefreshToken(refreshToken);
    if (!result) {
      await deleteSession();
      return NextResponse.json({ error: "Session expired. Please sign in again." }, { status: 401 });
    }
    if ("alreadyRotated" in result) {
      return NextResponse.json({ refreshed: false });
    }

    await setRotatedSessionCookies(result);
    return NextResponse.json({ user: result.session });
  } catch (error) {
    console.error("Session refresh failed:", error);
    return NextResponse.json({ error: "Unable to refresh the session." }, { status: 500 });
  }
}
