// src/proxy.ts
import { NextResponse } from "next/server"
import type { NextRequest } from "next/server"

export function proxy(request: NextRequest) {
  const hasSession = request.cookies.has("audit_access") || request.cookies.has("audit_refresh")
  const path = request.nextUrl.pathname

  const isProtected = ["/dashboard", "/websites", "/billing", "/admin", "/profile", "/adminPanel"]
    .some((prefix) => path === prefix || path.startsWith(`${prefix}/`))

  if (!hasSession && isProtected) {
    return NextResponse.redirect(new URL("/login", request.url))
  }

  return NextResponse.next()
}
export const config = {
  matcher: ["/dashboard/:path*", "/websites/:path*", "/billing/:path*", "/admin/:path*", "/profile/:path*", "/adminPanel/:path*"],
}
