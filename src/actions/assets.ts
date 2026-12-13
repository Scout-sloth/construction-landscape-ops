"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireViewer } from "@/lib/auth";
import { newId } from "@/lib/db";
import { envSql, sharedTables, sql } from "@/lib/repo";

function str(formData: FormData, key: string): string {
  return String(formData.get(key) ?? "").trim();
}

function normalizeAssetType(raw: string): string {
  const value = raw.trim().toLowerCase().replace(/\s+/g, "_");
  return value || "email";
}

function parseMetadata(raw: string): Record<string, unknown> {
  const trimmed = raw.trim();
  if (!trimmed) return {};
  try {
    const parsed = JSON.parse(trimmed) as unknown;
    if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
      return parsed as Record<string, unknown>;
    }
  } catch {
    // Ignore invalid JSON; store empty object.
  }
  return {};
}

export async function createAsset(formData: FormData) {
  const viewer = await requireViewer();
  const shared = sharedTables();
  const id = newId();
  const name = str(formData, "name") || "Untitled asset";
  const customType = str(formData, "custom_type");
  const assetType = customType
    ? normalizeAssetType(customType)
    : normalizeAssetType(str(formData, "asset_type"));

  await sql(
    `insert into ${shared.assets}
      (id, name, asset_type, subject, body, metadata, notes, created_by)
     values ($1, $2, $3, $4, $5, $6::jsonb, $7, $8)`,
    [
      id,
      name,
      assetType,
      str(formData, "subject"),
      str(formData, "body"),
      JSON.stringify(parseMetadata(str(formData, "metadata"))),
      str(formData, "notes"),
      viewer.sub,
    ],
  );

  revalidatePath("/assets");
  revalidatePath("/campaigns");
  redirect(`/assets/${id}`);
}

export async function updateAsset(formData: FormData) {
  await requireViewer();
  const shared = sharedTables();
  const id = str(formData, "id");
  const customType = str(formData, "custom_type");
  const assetType = customType
    ? normalizeAssetType(customType)
    : normalizeAssetType(str(formData, "asset_type"));

  await sql(
    `update ${shared.assets} set
      name = $2,
      asset_type = $3,
      subject = $4,
      body = $5,
      metadata = $6::jsonb,
      notes = $7,
      updated_at = now()
     where id = $1`,
    [
      id,
      str(formData, "name") || "Untitled asset",
      assetType,
      str(formData, "subject"),
      str(formData, "body"),
      JSON.stringify(parseMetadata(str(formData, "metadata"))),
      str(formData, "notes"),
    ],
  );

  revalidatePath("/assets");
  revalidatePath(`/assets/${id}`);
  revalidatePath("/campaigns");
}

export async function deleteAsset(formData: FormData) {
  await requireViewer();
  const shared = sharedTables();
  const id = str(formData, "id");

  await sql(`delete from ${shared.assets} where id = $1`, [id]);

  revalidatePath("/assets");
  revalidatePath("/campaigns");
  redirect("/assets");
}

export async function attachAssetToCampaign(formData: FormData) {
  await requireViewer();
  const campaignId = str(formData, "campaign_id");
  const assetId = str(formData, "asset_id");
  if (!campaignId || !assetId) {
    throw new Error("Campaign and asset are required");
  }

  const campaigns = await envSql<{ id: string }>((t) => ({
    text: `select id from ${t.campaigns} where id = $1`,
    params: [campaignId],
  }));
  if (!campaigns[0]) throw new Error("Campaign not found in this environment");

  const shared = sharedTables();
  const assets = await sql<{ id: string }>(
    `select id from ${shared.assets} where id = $1`,
    [assetId],
  );
  if (!assets[0]) throw new Error("Asset not found");

  const existing = await envSql<{ id: string }>((t) => ({
    text: `select id from ${t.campaign_assets}
           where campaign_id = $1 and asset_id = $2`,
    params: [campaignId, assetId],
  }));
  if (existing[0]) {
    revalidatePath(`/campaigns/${campaignId}`);
    return;
  }

  const maxOrder = await envSql<{ max: number | null }>((t) => ({
    text: `select max(sort_order)::int as max
           from ${t.campaign_assets}
           where campaign_id = $1`,
    params: [campaignId],
  }));
  const sortOrder = (maxOrder[0]?.max ?? 0) + 1;

  await envSql((t) => ({
    text: `insert into ${t.campaign_assets}
      (id, campaign_id, asset_id, sort_order)
     values ($1, $2, $3, $4)`,
    params: [newId(), campaignId, assetId, sortOrder],
  }));

  revalidatePath("/campaigns");
  revalidatePath(`/campaigns/${campaignId}`);
  revalidatePath("/assets");
  revalidatePath(`/assets/${assetId}`);
}

export async function detachAssetFromCampaign(formData: FormData) {
  await requireViewer();
  const campaignId = str(formData, "campaign_id");
  const linkId = str(formData, "link_id");

  await envSql((t) => ({
    text: `delete from ${t.campaign_assets}
           where id = $1 and campaign_id = $2`,
    params: [linkId, campaignId],
  }));

  revalidatePath("/campaigns");
  revalidatePath(`/campaigns/${campaignId}`);
  revalidatePath("/assets");
}

/** Apply an email asset's subject/body onto the campaign defaults. */
export async function applyAssetToCampaignCopy(formData: FormData) {
  await requireViewer();
  const campaignId = str(formData, "campaign_id");
  const assetId = str(formData, "asset_id");

  const shared = sharedTables();
  const assets = await sql<{
    subject: string;
    body: string;
    asset_type: string;
  }>(`select subject, body, asset_type from ${shared.assets} where id = $1`, [
    assetId,
  ]);
  const asset = assets[0];
  if (!asset) throw new Error("Asset not found");

  await envSql((t) => ({
    text: `update ${t.campaigns} set
      message_subject = case
        when $2 = 'email' and $3 <> '' then $3
        else message_subject
      end,
      message_body = case when $4 <> '' then $4 else message_body end,
      updated_at = now()
     where id = $1`,
    params: [campaignId, asset.asset_type, asset.subject, asset.body],
  }));

  revalidatePath(`/campaigns/${campaignId}`);
  revalidatePath("/campaigns");
}
