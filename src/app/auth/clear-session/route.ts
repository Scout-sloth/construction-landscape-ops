import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { ENV_COOKIE } from "@/lib/environment";
import { SESSION_COOKIE } from "@/lib/session";

/** Clears a signed session that no longer maps to a user (e.g. after PGlite recreate). */
export async function GET(request: Request) {
  const jar = await cookies();
  jar.delete(SESSION_COOKIE);
  jar.delete(ENV_COOKIE);
  return NextResponse.redirect(new URL("/login", request.url));
}
