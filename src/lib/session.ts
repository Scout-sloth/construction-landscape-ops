import { createHmac, timingSafeEqual } from "node:crypto";

export const SESSION_COOKIE = "plotline_session";

const SESSION_SECRET =
  process.env.PLOTLINE_SESSION_SECRET?.trim() || "plotline-local-dev-secret";

export function signSession(userId: string): string {
  const payload = Buffer.from(userId, "utf8").toString("base64url");
  const sig = createHmac("sha256", SESSION_SECRET)
    .update(payload)
    .digest("base64url");
  return `${payload}.${sig}`;
}

export function readSessionUserId(token: string | undefined): string | null {
  if (!token) return null;
  const [payload, sig] = token.split(".");
  if (!payload || !sig) return null;
  const expected = createHmac("sha256", SESSION_SECRET)
    .update(payload)
    .digest("base64url");
  try {
    if (
      !timingSafeEqual(Buffer.from(sig, "utf8"), Buffer.from(expected, "utf8"))
    ) {
      return null;
    }
  } catch {
    return null;
  }
  try {
    return Buffer.from(payload, "base64url").toString("utf8");
  } catch {
    return null;
  }
}

export function hasValidSessionCookie(token: string | undefined): boolean {
  return readSessionUserId(token) !== null;
}
