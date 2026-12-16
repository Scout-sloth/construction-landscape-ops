import { randomBytes, scryptSync, timingSafeEqual } from "node:crypto";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { newId, sql } from "./db";
import { sharedTables } from "./tables";
import type { AppEnvironment } from "./types";
import {
  readSessionUserId,
  SESSION_COOKIE,
  signSession,
} from "./session";

export type UserRole = "owner" | "dev";

export type Viewer = {
  id: string;
  /** Alias of id — used as created_by in writes. */
  sub: string;
  username: string;
  name: string;
  email: string;
  role: UserRole;
  simulated: boolean;
};

export { SESSION_COOKIE } from "./session";

/** Seed accounts. Passwords are never stored in source. */
export const DEMO_CREDENTIALS = [
  {
    username: "liveuser",
    role: "owner" as const,
    displayName: "Prod",
    environment: "live" as const,
  },
  {
    username: "sandboxuser",
    role: "dev" as const,
    displayName: "Dev",
    environment: "sandbox" as const,
  },
] as const;

/** Prior seed usernames → current (rename on ensure for existing DBs). */
const LEGACY_USERNAMES: Record<string, string> = {
  owner: "liveuser",
  dev: "sandboxuser",
};

function seedPasswordFor(username: string): string | null {
  const value =
    username === "liveuser"
      ? process.env.PLOTLINE_LIVEUSER_PASSWORD
      : username === "sandboxuser"
        ? process.env.PLOTLINE_SANDBOXUSER_PASSWORD
        : undefined;
  const trimmed = value?.trim();
  return trimmed ? trimmed : null;
}

export function environmentForRole(role: UserRole): AppEnvironment {
  return role === "owner" ? "live" : "sandbox";
}

export function roleAllowsEnvironment(
  role: UserRole,
  environment: AppEnvironment,
): boolean {
  return environmentForRole(role) === environment;
}

function hashPassword(password: string, salt?: string): string {
  const usedSalt = salt ?? randomBytes(16).toString("hex");
  const hash = scryptSync(password, usedSalt, 64).toString("hex");
  return `scrypt$${usedSalt}$${hash}`;
}

function verifyPassword(password: string, stored: string): boolean {
  const [algo, salt, hash] = stored.split("$");
  if (algo !== "scrypt" || !salt || !hash) return false;
  const next = scryptSync(password, salt, 64).toString("hex");
  try {
    return timingSafeEqual(Buffer.from(hash, "hex"), Buffer.from(next, "hex"));
  } catch {
    return false;
  }
}

export async function ensureSeedUsers(): Promise<void> {
  const users = sharedTables().users;
  for (const [legacy, next] of Object.entries(LEGACY_USERNAMES)) {
    await sql(`update ${users} set username = $1 where username = $2`, [
      next,
      legacy,
    ]);
  }

  for (const cred of DEMO_CREDENTIALS) {
    const existing = await sql<{
      id: string;
      password_hash: string;
      display_name: string;
    }>(
      `select id, password_hash, display_name from ${users} where username = $1`,
      [cred.username],
    );
    if (existing[0]) {
      // Never rewrite stored hashes from source. A restart or login must not
      // restore demo passwords or rotate production passwords from this file.
      if (existing[0].display_name !== cred.displayName) {
        await sql(
          `update ${users} set display_name = $1 where username = $2`,
          [cred.displayName, cred.username],
        );
      }
      continue;
    }
    const seedPassword = seedPasswordFor(cred.username);
    if (!seedPassword) {
      continue;
    }
    await sql(
      `insert into ${users} (id, username, password_hash, role, display_name)
       values ($1, $2, $3, $4, $5)`,
      [
        newId(),
        cred.username,
        hashPassword(seedPassword),
        cred.role,
        cred.displayName,
      ],
    );
  }
}

export async function authenticateUser(
  username: string,
  password: string,
): Promise<Viewer | null> {
  await ensureSeedUsers();
  const rows = await sql<{
    id: string;
    username: string;
    password_hash: string;
    role: UserRole;
    display_name: string;
  }>(
    `select id, username, password_hash, role, display_name
     from ${sharedTables().users} where username = $1`,
    [username],
  );
  const row = rows[0];
  if (!row || !verifyPassword(password, row.password_hash)) return null;
  return toViewer(row);
}

export async function createSession(viewer: Viewer): Promise<void> {
  const jar = await cookies();
  jar.set(SESSION_COOKIE, signSession(viewer.id), {
    path: "/",
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
  });
}

export async function clearSession(): Promise<void> {
  const jar = await cookies();
  jar.delete(SESSION_COOKIE);
}

export async function getViewer(): Promise<Viewer | null> {
  await ensureSeedUsers();
  const jar = await cookies();
  const userId = readSessionUserId(jar.get(SESSION_COOKIE)?.value);
  if (!userId) return null;
  const rows = await sql<{
    id: string;
    username: string;
    role: UserRole;
    display_name: string;
  }>(
    `select id, username, role, display_name from ${sharedTables().users} where id = $1`,
    [userId],
  );
  const row = rows[0];
  if (!row) return null;
  return toViewer(row);
}

function toViewer(row: {
  id: string;
  username: string;
  role: UserRole;
  display_name: string;
}): Viewer {
  return {
    id: row.id,
    sub: row.id,
    username: row.username,
    name: row.display_name,
    email: `${row.username}@plotline.local`,
    role: row.role,
    simulated: false,
  };
}

export async function requireViewer(): Promise<Viewer> {
  const viewer = await getViewer();
  if (!viewer) {
    throw new Error("Sign-in required");
  }
  return viewer;
}

export async function requireAuth(): Promise<Viewer> {
  const viewer = await getViewer();
  if (!viewer) {
    const jar = await cookies();
    // Stale signed cookie (user id gone after DB recreate) must be cleared in a
    // Route Handler — RSC cannot mutate cookies. Otherwise proxy may treat the
    // browser as signed-in while requireAuth keeps failing.
    if (jar.get(SESSION_COOKIE)?.value) {
      redirect("/auth/clear-session");
    }
    redirect("/login");
  }
  return viewer;
}
