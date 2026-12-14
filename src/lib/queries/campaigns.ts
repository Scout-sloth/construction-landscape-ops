import { applyCampaignDateTransitions } from "../campaign-lifecycle";
import { envSql, sharedTables } from "../repo";
import { ensureSeedData } from "../seed";
import type {
  Campaign,
  CampaignCommunication,
  CampaignRecipientGroup,
} from "../types";

export async function listCampaigns() {
  await ensureSeedData();
  await applyCampaignDateTransitions();
  return envSql<Campaign>((t, environment) => ({
    text: `select c.*,
            $1::text as environment,
            (
              select count(*)::int from ${t.campaign_communications} cc
              where cc.campaign_id = c.id
            ) as communication_count,
            (
              select count(*)::int from ${t.campaign_recipient_groups} rg
              where rg.campaign_id = c.id
            ) as recipient_group_count
     from ${t.campaigns} c
     order by c.updated_at desc, c.name asc`,
    params: [environment],
  }));
}

export async function getCampaign(id: string) {
  await ensureSeedData();
  await applyCampaignDateTransitions();
  const rows = await envSql<Campaign>((t, environment) => ({
    text: `select c.*,
            $2::text as environment,
            (
              select count(*)::int from ${t.campaign_communications} cc
              where cc.campaign_id = c.id
            ) as communication_count,
            (
              select count(*)::int from ${t.campaign_recipient_groups} rg
              where rg.campaign_id = c.id
            ) as recipient_group_count
     from ${t.campaigns} c
     where c.id = $1`,
    params: [id, environment],
  }));
  return rows[0] ?? null;
}

export async function listCampaignCommunications(campaignId: string) {
  await ensureSeedData();
  const shared = sharedTables();
  return envSql<CampaignCommunication>((t) => ({
    text: `select cc.*, a.name as asset_name
     from ${t.campaign_communications} cc
     left join ${shared.assets} a on a.id = cc.asset_id
     where cc.campaign_id = $1
     order by cc.sort_order asc, cc.scheduled_on nulls last, cc.created_at asc`,
    params: [campaignId],
  }));
}

export async function listCampaignRecipientGroups(campaignId: string) {
  await ensureSeedData();
  return envSql<CampaignRecipientGroup>((t) => ({
    text: `select *
     from ${t.campaign_recipient_groups}
     where campaign_id = $1
     order by sort_order asc, created_at asc`,
    params: [campaignId],
  }));
}
