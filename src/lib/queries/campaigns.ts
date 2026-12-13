import { ensureCampaignStages } from "../campaign-stages";
import { envSql, sharedTables, sql } from "../repo";
import { ensureSeedData } from "../seed";
import type {
  Campaign,
  CampaignResponse,
  CampaignStage,
  CampaignStatus,
  CampaignTemplate,
  Contact,
} from "../types";

async function queryCampaigns(opts?: {
  id?: string;
  activeOnly?: boolean;
}): Promise<Campaign[]> {
  return envSql<Campaign>((t, environment) => {
    if (opts?.id) {
      return {
        text: `select c.*,
                $2::text as environment,
                (
                  select count(*)::int
                  from ${t.contacts} ct
                  where ct.campaign_id = c.id
                ) as lead_count,
                (
                  select cs.name from ${t.campaign_stages} cs
                  where cs.campaign_id = c.id and cs.status = 'active'
                  order by cs.sort_order limit 1
                ) as active_stage,
                (
                  select cs.stage_key from ${t.campaign_stages} cs
                  where cs.campaign_id = c.id and cs.status = 'active'
                  order by cs.sort_order limit 1
                ) as active_stage_key
         from ${t.campaigns} c
         where c.id = $1`,
        params: [opts.id, environment],
      };
    }
    if (opts?.activeOnly) {
      return {
        text: `select c.*,
                $1::text as environment,
                (
                  select count(*)::int
                  from ${t.contacts} ct
                  where ct.campaign_id = c.id
                ) as lead_count,
                (
                  select cs.name from ${t.campaign_stages} cs
                  where cs.campaign_id = c.id and cs.status = 'active'
                  order by cs.sort_order limit 1
                ) as active_stage,
                (
                  select cs.stage_key from ${t.campaign_stages} cs
                  where cs.campaign_id = c.id and cs.status = 'active'
                  order by cs.sort_order limit 1
                ) as active_stage_key
         from ${t.campaigns} c
         where c.status <> 'completed'
         order by c.updated_at desc`,
        params: [environment],
      };
    }
    return {
      text: `select c.*,
              $1::text as environment,
              (
                select count(*)::int
                from ${t.contacts} ct
                where ct.campaign_id = c.id
              ) as lead_count,
              (
                select cs.name from ${t.campaign_stages} cs
                where cs.campaign_id = c.id and cs.status = 'active'
                order by cs.sort_order limit 1
              ) as active_stage,
              (
                select cs.stage_key from ${t.campaign_stages} cs
                where cs.campaign_id = c.id and cs.status = 'active'
                order by cs.sort_order limit 1
              ) as active_stage_key
       from ${t.campaigns} c
       order by c.updated_at desc`,
      params: [environment],
    };
  });
}

async function withStageBackfill(
  rows: Campaign[],
  reload: () => Promise<Campaign[]>,
): Promise<Campaign[]> {
  let inserted = false;
  for (const row of rows) {
    const created = await ensureCampaignStages(
      row.id,
      row.status as CampaignStatus,
    );
    if (created) inserted = true;
  }
  return inserted ? reload() : rows;
}

export async function listCampaigns() {
  await ensureSeedData();
  const rows = await queryCampaigns();
  return withStageBackfill(rows, () => queryCampaigns());
}

/** Working campaigns for the /campaigns landing (excludes completed). */
export async function listActiveCampaigns() {
  await ensureSeedData();
  const rows = await queryCampaigns({ activeOnly: true });
  return withStageBackfill(rows, () => queryCampaigns({ activeOnly: true }));
}

export async function getCampaign(id: string) {
  await ensureSeedData();
  const rows = await queryCampaigns({ id });
  const campaign = rows[0] ?? null;
  if (!campaign) return null;
  await ensureCampaignStages(campaign.id, campaign.status as CampaignStatus);
  const refreshed = await queryCampaigns({ id });
  return refreshed[0] ?? campaign;
}

export async function listCampaignStages(campaignId: string) {
  await ensureCampaignStages(campaignId);
  return envSql<CampaignStage>((t) => ({
    text: `select cs.*
           from ${t.campaign_stages} cs
           where cs.campaign_id = $1
           order by cs.sort_order asc`,
    params: [campaignId],
  }));
}

export async function listCampaignLeads(campaignId: string) {
  return envSql<Contact>((t, environment) => ({
    text: `select *, $2::text as environment
           from ${t.contacts}
           where campaign_id = $1
           order by updated_at desc`,
    params: [campaignId, environment],
  }));
}

export async function listCampaignResponses(campaignId: string) {
  return envSql<CampaignResponse>((t) => ({
    text: `select r.*,
            ct.name as contact_name
           from ${t.campaign_responses} r
           left join ${t.contacts} ct on ct.id = r.contact_id
           where r.campaign_id = $1
           order by r.recorded_at desc
           limit 25`,
    params: [campaignId],
  }));
}

export async function listCampaignTemplates() {
  await ensureSeedData();
  const shared = sharedTables();
  return sql<CampaignTemplate>(
    `select * from ${shared.campaign_templates} order by updated_at desc, name asc`,
  );
}
