import { cookies } from "next/headers";
import {
  environmentForRole,
  getViewer,
  type UserRole,
} from "./auth";

export const ENVIRONMENTS = ["live", "sandbox"] as const;
export type AppEnvironment = (typeof ENVIRONMENTS)[number];

export const ENV_COOKIE = "plotline_env";

export const ENV_LABELS: Record<AppEnvironment, string> = {
  live: "Live",
  sandbox: "Sandbox",
};

export function isAppEnvironment(value: string): value is AppEnvironment {
  return value === "live" || value === "sandbox";
}

/**
 * Active data environment is forced by role:
 * Owner → live only, Dev → sandbox only.
 * Cookie preference is ignored when a session is present.
 */
export async function getActiveEnvironment(): Promise<AppEnvironment> {
  const viewer = await getViewer();
  if (viewer) {
    return environmentForRole(viewer.role);
  }
  const jar = await cookies();
  const raw = jar.get(ENV_COOKIE)?.value ?? "live";
  return isAppEnvironment(raw) ? raw : "live";
}

export function forcedEnvironmentLabel(role: UserRole): string {
  return ENV_LABELS[environmentForRole(role)];
}
