import { envSql, sharedTables, sql } from "../repo";
import { ensureSeedData } from "../seed";
import type {
  Campaign,
  CampaignResponse,
  CampaignTemplate,
  Contact,
} from "../types";

export async function listCampaigns() {
  await ensureSeedData();
  return envSql<Campaign>((t, environment) => ({
    text: `select c.*,
            $1::text as environment,
            (
              select count(*)::int
              from ${t.contacts} ct
              where ct.campaign_id = c.id
            ) as lead_count
     from ${t.campaigns} c
     order by c.updated_at desc`,
    params: [environment],
  }));
}

/** Working campaigns for the /campaigns landing (excludes completed). */
export async function listActiveCampaigns() {
  await ensureSeedData();
  return envSql<Campaign>((t, environment) => ({
    text: `select c.*,
            $1::text as environment,
            (
              select count(*)::int
              from ${t.contacts} ct
              where ct.campaign_id = c.id
            ) as lead_count
     from ${t.campaigns} c
     where c.status <> 'completed'
     order by c.updated_at desc`,
    params: [environment],
  }));
}

export async function getCampaign(id: string) {
  await ensureSeedData();
  const rows = await envSql<Campaign>((t, environment) => ({
    text: `select c.*,
            $2::text as environment,
            (
              select count(*)::int
              from ${t.contacts} ct
              where ct.campaign_id = c.id
            ) as lead_count
     from ${t.campaigns} c
     where c.id = $1`,
    params: [id, environment],
  }));
  return rows[0] ?? null;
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
