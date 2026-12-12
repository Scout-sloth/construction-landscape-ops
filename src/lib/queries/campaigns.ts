import { sql } from "../db";
import { ensureSeedData } from "../seed";
import type { Campaign, Contact } from "../types";

export async function listCampaigns() {
  await ensureSeedData();
  return sql<Campaign>(
    `select c.*,
            (
              select count(*)::int from contacts ct where ct.campaign_id = c.id
            ) as lead_count
     from campaigns c
     order by c.updated_at desc`,
  );
}

export async function getCampaign(id: string) {
  await ensureSeedData();
  const rows = await sql<Campaign>(
    `select c.*,
            (
              select count(*)::int from contacts ct where ct.campaign_id = c.id
            ) as lead_count
     from campaigns c
     where c.id = $1`,
    [id],
  );
  return rows[0] ?? null;
}

export async function listCampaignLeads(campaignId: string) {
  return sql<Contact>(
    `select * from contacts
     where campaign_id = $1
     order by updated_at desc`,
    [campaignId],
  );
}
