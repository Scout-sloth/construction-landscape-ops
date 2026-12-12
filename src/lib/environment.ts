import { cookies } from "next/headers";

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

export async function getActiveEnvironment(): Promise<AppEnvironment> {
  const jar = await cookies();
  const raw = jar.get(ENV_COOKIE)?.value ?? "live";
  return isAppEnvironment(raw) ? raw : "live";
}
