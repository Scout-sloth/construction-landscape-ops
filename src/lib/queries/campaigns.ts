import {
  applyCampaignDateTransitions,
  ensureCampaignStages,
} from "../campaign-lifecycle";
import { processDueScheduledCampaignEmails } from "../campaign-scheduled-send";
import { envSql, sharedTables } from "../repo";
import { ensureSeedData } from "../seed";
import type {
  Campaign,
  CampaignCommunication,
  CampaignCommunicationReply,
  CampaignRecipientGroup,
  CampaignStage,
} from "../types";

/** Due scheduled sends first, then end-date closeout — same-day end still delivers. */
async function runCampaignMaintenance() {
  await processDueScheduledCampaignEmails();
  await applyCampaignDateTransitions();
}

export async function listCampaigns() {
  await ensureSeedData();
  await runCampaignMaintenance();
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
            ) as recipient_group_count,
            (
              select cs.name from ${t.campaign_stages} cs
              where cs.campaign_id = c.id and cs.status = 'active'
              order by cs.sort_order asc
              limit 1
            ) as active_stage,
            (
              select cs.stage_key from ${t.campaign_stages} cs
              where cs.campaign_id = c.id and cs.status = 'active'
              order by cs.sort_order asc
              limit 1
            ) as active_stage_key
     from ${t.campaigns} c
     order by c.updated_at desc, c.name asc`,
    params: [environment],
  }));
}

export async function getCampaign(id: string) {
  await ensureSeedData();
  await runCampaignMaintenance();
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
            ) as recipient_group_count,
            (
              select cs.name from ${t.campaign_stages} cs
              where cs.campaign_id = c.id and cs.status = 'active'
              order by cs.sort_order asc
              limit 1
            ) as active_stage,
            (
              select cs.stage_key from ${t.campaign_stages} cs
              where cs.campaign_id = c.id and cs.status = 'active'
              order by cs.sort_order asc
              limit 1
            ) as active_stage_key
     from ${t.campaigns} c
     where c.id = $1`,
    params: [id, environment],
  }));
  const campaign = rows[0] ?? null;
  if (campaign) {
    await ensureCampaignStages(
      campaign.environment,
      campaign.id,
      campaign.status,
    );
  }
  return campaign;
}

export async function listCampaignStages(campaignId: string) {
  await ensureSeedData();
  await runCampaignMaintenance();
  const campaign = await envSql<{ id: string; status: string; environment: string }>(
    (t, environment) => ({
      text: `select id, status, $2::text as environment from ${t.campaigns} where id = $1`,
      params: [campaignId, environment],
    }),
  );
  if (campaign[0]) {
    await ensureCampaignStages(
      campaign[0].environment as "live" | "sandbox",
      campaign[0].id,
      campaign[0].status,
    );
  }
  return envSql<CampaignStage>((t) => ({
    text: `select *
     from ${t.campaign_stages}
     where campaign_id = $1
     order by sort_order asc`,
    params: [campaignId],
  }));
}

export async function listCampaignCommunications(campaignId: string) {
  await ensureSeedData();
  const shared = sharedTables();
  return envSql<CampaignCommunication>((t) => ({
    text: `select cc.*, a.name as asset_name
     from ${t.campaign_communications} cc
     left join ${shared.assets} a on a.id = cc.asset_id
     where cc.campaign_id = $1
     order by
       case when cc.intent = 'ad_hoc' then 1 else 0 end,
       cc.sort_order asc,
       cc.scheduled_on nulls last,
       cc.created_at asc`,
    params: [campaignId],
  }));
}

export async function listCampaignRecipientGroups(campaignId: string) {
  await ensureSeedData();
  return envSql<CampaignRecipientGroup>((t) => ({
    text: `select rg.*,
            a.name as audience_name,
            a.source_kind as audience_source_kind,
            a.integration_status as audience_integration_status
     from ${t.campaign_recipient_groups} rg
     left join ${t.audiences} a on a.id = rg.audience_id
     where rg.campaign_id = $1
     order by rg.sort_order asc, rg.created_at asc`,
    params: [campaignId],
  }));
}

export async function listCampaignCommunicationReplies(campaignId: string) {
  await ensureSeedData();
  return envSql<CampaignCommunicationReply>((t) => ({
    text: `select r.*, c.name as contact_name
     from ${t.campaign_communication_replies} r
     left join ${t.contacts} c on c.id = r.contact_id
     where r.campaign_id = $1
     order by r.occurred_at desc, r.created_at desc`,
    params: [campaignId],
  }));
}
