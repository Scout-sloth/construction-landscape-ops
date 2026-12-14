import { sql } from "./db";
import type { CampaignStatus } from "./types";

/** Statuses at or past the Ready-to-launch lock point. */
const LOCKED_STATUSES = new Set<CampaignStatus>([
  "ready_to_launch",
  "active",
  "paused",
  "completed",
]);

/**
 * Ready to launch is the lock point: name, notes, start date, and recipient
 * groups freeze. Draft stays editable. Communications remain editable after lock.
 */
export function isCampaignLaunchLocked(
  status: string | null | undefined,
): boolean {
  return LOCKED_STATUSES.has((status ?? "").trim() as CampaignStatus);
}

/** Calendar day in America/Los_Angeles as YYYY-MM-DD. */
export function todayPacificYmd(date = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Los_Angeles",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(date);
}

/**
 * Apply date-driven status transitions for both environments.
 * - Ready to launch → Active when start_date <= today (Draft never auto-starts)
 * - Ready / Active / Paused → Completed when end_date <= today
 *
 * Safe to call on page loads and before mutations (idempotent). Completes
 * first so a ready campaign whose end date already passed closes without
 * briefly becoming active.
 */
export async function applyCampaignDateTransitions(
  today = todayPacificYmd(),
): Promise<{ completed: number; activated: number }> {
  let completed = 0;
  let activated = 0;

  for (const schema of ["live", "sandbox"] as const) {
    const closed = await sql<{ id: string }>(
      `update ${schema}.campaigns
       set status = 'completed', updated_at = now()
       where status in ('ready_to_launch', 'active', 'paused')
         and end_date is not null
         and end_date <= $1::date
       returning id`,
      [today],
    );
    completed += closed.length;

    const started = await sql<{ id: string }>(
      `update ${schema}.campaigns
       set status = 'active', updated_at = now()
       where status = 'ready_to_launch'
         and start_date is not null
         and start_date <= $1::date
       returning id`,
      [today],
    );
    activated += started.length;
  }

  return { completed, activated };
}
