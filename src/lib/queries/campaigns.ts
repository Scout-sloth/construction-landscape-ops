import { sql } from "../db";
import { getActiveEnvironment } from "../environment";
import { ensureSeedData } from "../seed";
import type { Campaign, Contact } from "../types";

export async function listCampaigns() {
  await ensureSeedData();
  const environment = await getActiveEnvironment();
  return sql<Campaign>(
    `select c.*,
            (
              select count(*)::int
              from contacts ct
              where ct.campaign_id = c.id and ct.environment = c.environment
            ) as lead_count
     from campaigns c
     where c.environment = $1
     order by c.updated_at desc`,
    [environment],
  );
}

export async function getCampaign(id: string) {
  await ensureSeedData();
  const environment = await getActiveEnvironment();
  const rows = await sql<Campaign>(
    `select c.*,
            (
              select count(*)::int
              from contacts ct
              where ct.campaign_id = c.id and ct.environment = c.environment
            ) as lead_count
     from campaigns c
     where c.id = $1 and c.environment = $2`,
    [id, environment],
  );
  return rows[0] ?? null;
}

export async function listCampaignLeads(campaignId: string) {
  const environment = await getActiveEnvironment();
  return sql<Contact>(
    `select * from contacts
     where campaign_id = $1 and environment = $2
     order by updated_at desc`,
    [campaignId, environment],
  );
}
