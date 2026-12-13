import { newId } from "./db";
import { envSql } from "./repo";
import {
  CAMPAIGN_WORKFLOW_STAGES,
  type CampaignStageKey,
  type CampaignStatus,
  type StageStatus,
} from "./types";

function activeKeyForStatus(status: CampaignStatus): CampaignStageKey | null {
  if (status === "completed") return null;
  if (status === "active" || status === "paused") return "track";
  return "define";
}

function statusForStage(
  stageKey: CampaignStageKey,
  activeKey: CampaignStageKey | null,
): StageStatus {
  if (activeKey === null) return "done";
  const order = CAMPAIGN_WORKFLOW_STAGES.map((stage) => stage.key);
  const stageIndex = order.indexOf(stageKey);
  const activeIndex = order.indexOf(activeKey);
  if (stageIndex < activeIndex) return "done";
  if (stageIndex === activeIndex) return "active";
  return "pending";
}

/** Insert the five fixed stages when a campaign has none yet. Returns true if inserted. */
export async function ensureCampaignStages(
  campaignId: string,
  campaignStatus?: CampaignStatus,
): Promise<boolean> {
  const existing = await envSql<{ id: string }>((t) => ({
    text: `select id from ${t.campaign_stages} where campaign_id = $1 limit 1`,
    params: [campaignId],
  }));
  if (existing[0]) return false;

  let resolved: CampaignStatus = campaignStatus ?? "draft";
  if (!campaignStatus) {
    const rows = await envSql<{ status: CampaignStatus }>((t) => ({
      text: `select status from ${t.campaigns} where id = $1`,
      params: [campaignId],
    }));
    resolved = rows[0]?.status ?? "draft";
  }

  const activeKey = activeKeyForStatus(resolved);
  for (const stage of CAMPAIGN_WORKFLOW_STAGES) {
    const stageStatus = statusForStage(stage.key, activeKey);
    await envSql((t) => ({
      text: `insert into ${t.campaign_stages}
        (id, campaign_id, stage_key, name, sort_order, status, checklist, completed_at)
       values ($1,$2,$3,$4,$5,$6,$7,$8)
       on conflict (campaign_id, stage_key) do nothing`,
      params: [
        newId(),
        campaignId,
        stage.key,
        stage.name,
        stage.sort_order,
        stageStatus,
        stage.checklist,
        stageStatus === "done" ? new Date().toISOString() : null,
      ],
    }));
  }
  return true;
}

/** Seed stages for a brand-new campaign (Define is active). */
export async function seedNewCampaignStages(campaignId: string): Promise<void> {
  for (const [index, stage] of CAMPAIGN_WORKFLOW_STAGES.entries()) {
    await envSql((t) => ({
      text: `insert into ${t.campaign_stages}
        (id, campaign_id, stage_key, name, sort_order, status, checklist)
       values ($1,$2,$3,$4,$5,$6,$7)`,
      params: [
        newId(),
        campaignId,
        stage.key,
        stage.name,
        stage.sort_order,
        index === 0 ? "active" : "pending",
        stage.checklist,
      ],
    }));
  }
}
