import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { hasValidSessionCookie, SESSION_COOKIE } from "@/lib/session";

const PUBLIC_PATHS = new Set(["/login", "/auth/clear-session"]);

function isPublicPath(pathname: string): boolean {
  if (PUBLIC_PATHS.has(pathname)) return true;
  // Resend inbound — Svix/Bearer via optional RESEND_WEBHOOK_SECRET, not session.
  if (pathname === "/api/webhooks/resend" || pathname.startsWith("/api/webhooks/resend/")) {
    return true;
  }
  return false;
}

export function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;
  if (
    pathname.startsWith("/_next") ||
    pathname.startsWith("/favicon") ||
    pathname.includes(".")
  ) {
    return NextResponse.next();
  }

  const authed = hasValidSessionCookie(
    request.cookies.get(SESSION_COOKIE)?.value,
  );
  const isPublic = isPublicPath(pathname);

  if (!authed && !isPublic) {
    const login = new URL("/login", request.url);
    login.searchParams.set("next", pathname);
    return NextResponse.redirect(login);
  }

  // Do not bounce signed-in cookies away from /login here. After a DB recreate
  // the cookie can still verify while the user id is gone; bouncing /login → /
  // plus a Suspense-wrapped requireAuth redirect caused an infinite reload loop.
  // The login page redirects itself only when getViewer() finds a real user.

  return NextResponse.next();
}

export const config = {
  matcher: ["/((?!_next/static|_next/image).*)"],
};
