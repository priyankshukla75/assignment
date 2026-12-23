// src/proxy.ts
import { NextResponse } from "next/server"
import type { NextRequest } from "next/server"

export function proxy(request: NextRequest) {
  const token = request.cookies.get("session")?.value
  const path = request.nextUrl.pathname

  if (!token && (path.startsWith("/dashboard") || path.startsWith("/profile") || path.startsWith("/adminPanel"))) {
    return NextResponse.redirect(new URL("/login", request.url))
  }

  return NextResponse.next()
}
export const config = {
  matcher: ["/dashboard/:path*", "/profile/:path*", "/adminPanel/:path*"],
}
