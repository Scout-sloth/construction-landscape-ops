import { newId, sql } from "./db";
import type {
  CampaignStage,
  CampaignStageKey,
  CampaignStatus,
  StageStatus,
} from "./types";
import { CAMPAIGN_STAGE_DEFS } from "./types";

/** Status synced from the active stage position. */
export const CAMPAIGN_STATUS_SET = new Set<CampaignStatus>([
  "planning",
  "active",
  "monitoring",
]);

/**
 * Name and proposed start date stay editable through Define and
 * Audience & communications. Locked once Audience is completed
 * (campaign advances into In flight / Closeout).
 */
export function isCampaignIdentityLocked(
  stages: Pick<CampaignStage, "stage_key" | "status">[],
): boolean {
  const audience = stages.find((s) => s.stage_key === "audience");
  return audience?.status === "done";
}

/** Recipient groups lock once Audience & communications is left. */
export function isCampaignAudienceLocked(
  stages: Pick<CampaignStage, "stage_key" | "status">[],
): boolean {
  const audience = stages.find((s) => s.stage_key === "audience");
  return audience?.status === "done";
}

/**
 * Scheduled communications and recipient groups belong to Audience &
 * communications and later stages. Define (high-level details) hides them.
 *
 * Current rows use stage_key define / audience / in_flight / closeout.
 * If an older row is active under a different key, sort_order 1 stays
 * hidden and later stages stay visible.
 */
export function hasReachedCampaignAudienceStage(
  stages: Pick<CampaignStage, "stage_key" | "status" | "sort_order">[],
): boolean {
  const define = stages.find((s) => s.stage_key === "define");
  if (define?.status === "active") return false;

  const active = stages.find((s) => s.status === "active");
  if (active?.stage_key === "define") return false;

  if (
    active?.stage_key === "audience" ||
    active?.stage_key === "in_flight" ||
    active?.stage_key === "closeout"
  ) {
    return true;
  }

  const audience = stages.find((s) => s.stage_key === "audience");
  if (audience?.status === "active" || audience?.status === "done") {
    return true;
  }

  if (!active) return false;
  return Number(active.sort_order) >= 2;
}

/**
 * Attach or remove recipient groups only while Audience & communications
 * is the active stage. Define is too early; later stages are locked.
 */
export function isCampaignAudienceEditable(
  stages: Pick<CampaignStage, "stage_key" | "status" | "sort_order">[],
): boolean {
  if (isCampaignAudienceLocked(stages)) return false;
  const active = stages.find((s) => s.status === "active");
  if (!active) return false;
  if (active.stage_key === "audience") return true;
  if (
    active.stage_key === "define" ||
    active.stage_key === "in_flight" ||
    active.stage_key === "closeout"
  ) {
    return false;
  }
  return Number(active.sort_order) === 2;
}

/**
 * Communications can be attached/edited during Audience & communications
 * and In flight. Locked once In flight is left (Closeout).
 */
export function isCampaignCommunicationsLocked(
  stages: Pick<CampaignStage, "stage_key" | "status">[],
): boolean {
  const inFlight = stages.find((s) => s.stage_key === "in_flight");
  return inFlight?.status === "done";
}

/**
 * Attach / reschedule / remove is allowed only while Audience or In flight
 * is the active stage. Define is too early; Closeout is locked.
 *
 * Current rows use stage_key audience / in_flight. If an older row is active
 * under a different key, the second and third stages are still the scheduling
 * window. Define and Closeout stay closed.
 */
export function isCampaignCommunicationsEditable(
  stages: Pick<CampaignStage, "stage_key" | "status" | "sort_order">[],
): boolean {
  const active = stages.find((s) => s.status === "active");
  if (!active) return false;
  if (active.stage_key === "audience" || active.stage_key === "in_flight") {
    return true;
  }
  if (active.stage_key === "define" || active.stage_key === "closeout") {
    return false;
  }
  const order = Number(active.sort_order);
  return order === 2 || order === 3;
}

/**
 * Ad hoc compose/send is In flight only — not Define, Audience, or Closeout.
 */
export function isCampaignAdHocSendAllowed(
  stages: Pick<CampaignStage, "stage_key" | "status">[],
): boolean {
  return activeCampaignStageKey(stages) === "in_flight";
}

/** End date editable until Closeout (monitoring). */
export function isCampaignEndDateLocked(
  stages: Pick<CampaignStage, "stage_key" | "status">[],
): boolean {
  const closeout = stages.find((s) => s.stage_key === "closeout");
  return closeout?.status === "active" || closeout?.status === "done";
}

export function activeCampaignStageKey(
  stages: Pick<CampaignStage, "stage_key" | "status">[],
): CampaignStageKey | null {
  const active = stages.find((s) => s.status === "active");
  return (active?.stage_key as CampaignStageKey | undefined) ?? null;
}

export function statusForActiveStage(
  key: CampaignStageKey | null | undefined,
): CampaignStatus {
  if (key === "in_flight") return "active";
  if (key === "closeout") return "monitoring";
  return "planning";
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

function seedStatusesForCampaignStatus(
  status: string,
): Record<CampaignStageKey, StageStatus> {
  if (status === "monitoring" || status === "completed") {
    return {
      define: "done",
      audience: "done",
      in_flight: "done",
      closeout: "active",
    };
  }
  if (status === "active" || status === "paused") {
    return {
      define: "done",
      audience: "done",
      in_flight: "active",
      closeout: "pending",
    };
  }
  return {
    define: "active",
    audience: "pending",
    in_flight: "pending",
    closeout: "pending",
  };
}

/**
 * Ensure the four fixed stages exist for a campaign. Idempotent.
 * New / planning campaigns start on Define; legacy status maps into position.
 */
export async function ensureCampaignStages(
  schema: "live" | "sandbox",
  campaignId: string,
  campaignStatus: string,
): Promise<void> {
  const existing = await sql<{ stage_key: string }>(
    `select stage_key from ${schema}.campaign_stages where campaign_id = $1`,
    [campaignId],
  );
  if (existing.length >= CAMPAIGN_STAGE_DEFS.length) return;

  const have = new Set(existing.map((r) => r.stage_key));
  const statuses = seedStatusesForCampaignStatus(campaignStatus);

  for (const def of CAMPAIGN_STAGE_DEFS) {
    if (have.has(def.key)) continue;
    const stageStatus = statuses[def.key];
    await sql(
      `insert into ${schema}.campaign_stages
        (id, campaign_id, stage_key, name, sort_order, status, checklist, completed_at)
       values ($1, $2, $3, $4, $5, $6, $7, $8)
       on conflict (campaign_id, stage_key) do nothing`,
      [
        newId(),
        campaignId,
        def.key,
        def.name,
        def.sort_order,
        stageStatus,
        def.checklist,
        stageStatus === "done" ? new Date().toISOString() : null,
      ],
    );
  }
}

/** Backfill stages for every campaign in both environments. */
export async function ensureAllCampaignStages(): Promise<void> {
  for (const schema of ["live", "sandbox"] as const) {
    const campaigns = await sql<{ id: string; status: string }>(
      `select id, status from ${schema}.campaigns`,
    );
    for (const campaign of campaigns) {
      await ensureCampaignStages(schema, campaign.id, campaign.status);
    }
  }
}

/**
 * Auto-advance In flight → Closeout & monitoring after the end date has passed.
 * The end date itself stays In flight so scheduled communications can still be
 * attached, rescheduled, and sent on that last Pacific day. Stage 4 stays open
 * (never auto-completes). Start date does not auto-advance into In flight —
 * that stays a manual Complete like project stages.
 */
export async function applyCampaignDateTransitions(
  today = todayPacificYmd(),
): Promise<{ closedOut: number }> {
  await ensureAllCampaignStages();

  let closedOut = 0;

  for (const schema of ["live", "sandbox"] as const) {
    const rows = await sql<{
      campaign_id: string;
      stage_id: string;
    }>(
      `select c.id as campaign_id, s.id as stage_id
       from ${schema}.campaigns c
       join ${schema}.campaign_stages s
         on s.campaign_id = c.id and s.stage_key = 'in_flight'
       where s.status = 'active'
         and c.end_date is not null
         and c.end_date < $1::date`,
      [today],
    );

    for (const row of rows) {
      await sql(
        `update ${schema}.campaign_stages
         set status = 'done', completed_at = now()
         where id = $1`,
        [row.stage_id],
      );
      await sql(
        `update ${schema}.campaign_stages
         set status = 'active'
         where campaign_id = $1 and stage_key = 'closeout' and status = 'pending'`,
        [row.campaign_id],
      );
      await sql(
        `update ${schema}.campaigns
         set status = 'monitoring', updated_at = now()
         where id = $1`,
        [row.campaign_id],
      );
      closedOut += 1;
    }
  }

  return { closedOut };
}
