import { envSql, sharedTables, sql } from "../repo";
import { ensureSeedData } from "../seed";
import type { Asset, CampaignAsset, CampaignOutreach } from "../types";

export async function listAssets(assetType?: string) {
  await ensureSeedData();
  const shared = sharedTables();
  const type = assetType?.trim();
  if (type) {
    return sql<Asset>(
      `select * from ${shared.assets}
       where asset_type = $1
       order by updated_at desc, name asc`,
      [type],
    );
  }
  return sql<Asset>(
    `select * from ${shared.assets}
     order by updated_at desc, name asc`,
  );
}

export async function getAsset(id: string) {
  await ensureSeedData();
  const shared = sharedTables();
  const rows = await sql<Asset>(
    `select * from ${shared.assets} where id = $1`,
    [id],
  );
  return rows[0] ?? null;
}

export async function listCampaignAssets(campaignId: string) {
  const shared = sharedTables();
  return envSql<CampaignAsset>((t) => ({
    text: `select ca.*,
            a.name as asset_name,
            a.asset_type as asset_type,
            a.subject as asset_subject,
            a.body as asset_body
           from ${t.campaign_assets} ca
           join ${shared.assets} a on a.id = ca.asset_id
           where ca.campaign_id = $1
           order by ca.sort_order asc, ca.created_at asc`,
    params: [campaignId],
  }));
}

/** Assets not yet linked to this campaign (for the picker). */
export async function listUnlinkedAssets(campaignId: string) {
  await ensureSeedData();
  const shared = sharedTables();
  return envSql<Asset>((t) => ({
    text: `select a.*
           from ${shared.assets} a
           where not exists (
             select 1
             from ${t.campaign_assets} ca
             where ca.campaign_id = $1 and ca.asset_id = a.id
           )
           order by a.asset_type asc, a.name asc`,
    params: [campaignId],
  }));
}

/** Scheduled channel + message rows for a campaign (from asset templates). */
export async function listCampaignOutreaches(campaignId: string) {
  const shared = sharedTables();
  return envSql<CampaignOutreach>((t) => ({
    text: `select o.*,
            a.name as asset_name
           from ${t.campaign_outreaches} o
           left join ${shared.assets} a on a.id = o.asset_id
           where o.campaign_id = $1
           order by
             o.scheduled_on asc nulls last,
             o.sort_order asc,
             o.created_at asc`,
    params: [campaignId],
  }));
}
