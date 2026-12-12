import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { hasValidSessionCookie, SESSION_COOKIE } from "@/lib/session";

const PUBLIC_PATHS = new Set(["/login"]);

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
  const isPublic = PUBLIC_PATHS.has(pathname);

  if (!authed && !isPublic) {
    const login = new URL("/login", request.url);
    login.searchParams.set("next", pathname);
    return NextResponse.redirect(login);
  }

  if (authed && isPublic) {
    return NextResponse.redirect(new URL("/", request.url));
  }

  return NextResponse.next();
}

export const config = {
  matcher: ["/((?!_next/static|_next/image).*)"],
};
