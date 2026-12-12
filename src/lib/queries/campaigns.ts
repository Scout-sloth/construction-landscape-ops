import { envSql } from "../repo";
import { ensureSeedData } from "../seed";
import type { Campaign, Contact } from "../types";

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
