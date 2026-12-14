"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireViewer } from "@/lib/auth";
import {
  applyCampaignDateTransitions,
  isCampaignLaunchLocked,
} from "@/lib/campaign-lifecycle";
import { newId } from "@/lib/db";
import { envSql, sharedTables, sql } from "@/lib/repo";
import type { Asset, Campaign, CampaignStatus } from "@/lib/types";

const STATUS_SET = new Set<CampaignStatus>([
  "draft",
  "ready_to_launch",
  "active",
  "paused",
  "completed",
]);

function str(formData: FormData, key: string): string {
  return String(formData.get(key) ?? "").trim();
}

function optionalDate(formData: FormData, key: string): string | null {
  const value = str(formData, key);
  if (!value) return null;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    throw new Error(`Invalid date for ${key}`);
  }
  return value;
}

function parseStatus(raw: string): CampaignStatus {
  return STATUS_SET.has(raw as CampaignStatus)
    ? (raw as CampaignStatus)
    : "draft";
}

function revalidateCampaign(id?: string) {
  revalidatePath("/");
  revalidatePath("/campaigns");
  if (id) revalidatePath(`/campaigns/${id}`);
}

async function getCampaignRow(id: string): Promise<Campaign | null> {
  const rows = await envSql<Campaign>((t, environment) => ({
    text: `select c.*, $2::text as environment from ${t.campaigns} c where c.id = $1`,
    params: [id, environment],
  }));
  return rows[0] ?? null;
}

async function assertRecipientGroupsUnlocked(campaignId: string) {
  await applyCampaignDateTransitions();
  const campaign = await getCampaignRow(campaignId);
  if (!campaign) throw new Error("Campaign not found in this environment");
  if (isCampaignLaunchLocked(campaign.status)) {
    throw new Error(
      "Recipient groups are locked once the campaign is Ready to launch",
    );
  }
  return campaign;
}

export async function createCampaign(formData: FormData) {
  const viewer = await requireViewer();
  const id = newId();
  const name = str(formData, "name") || "Untitled campaign";
  const startDate = optionalDate(formData, "start_date");
  const endDate = optionalDate(formData, "end_date");
  if (startDate && endDate && endDate < startDate) {
    throw new Error("End date must be on or after start date");
  }

  await envSql((t) => ({
    text: `insert into ${t.campaigns}
      (id, name, status, start_date, end_date, notes, created_by)
     values ($1, $2, $3, $4, $5, $6, $7)`,
    params: [
      id,
      name,
      parseStatus(str(formData, "status")),
      startDate,
      endDate,
      str(formData, "notes"),
      viewer.sub,
    ],
  }));

  await applyCampaignDateTransitions();
  revalidateCampaign(id);
  redirect(`/campaigns/${id}`);
}

export async function updateCampaign(formData: FormData) {
  await requireViewer();
  const id = str(formData, "id");
  if (!id) throw new Error("Campaign id is required");

  await applyCampaignDateTransitions();
  const existing = await getCampaignRow(id);
  if (!existing) throw new Error("Campaign not found in this environment");

  const locked = isCampaignLaunchLocked(existing.status);
  const nextStatus = parseStatus(str(formData, "status"));
  const endDate = optionalDate(formData, "end_date");

  const name = locked
    ? existing.name
    : str(formData, "name") || "Untitled campaign";
  const notes = locked ? existing.notes : str(formData, "notes");
  const startDate = locked
    ? existing.start_date
      ? String(existing.start_date).slice(0, 10)
      : null
    : optionalDate(formData, "start_date");

  if (startDate && endDate && endDate < startDate) {
    throw new Error("End date must be on or after start date");
  }

  await envSql((t) => ({
    text: `update ${t.campaigns} set
      name = $2,
      status = $3,
      start_date = $4,
      end_date = $5,
      notes = $6,
      updated_at = now()
     where id = $1`,
    params: [id, name, nextStatus, startDate, endDate, notes],
  }));

  // Re-apply in case status moved to ready_to_launch with a start date today/past.
  await applyCampaignDateTransitions();
  revalidateCampaign(id);
}

export async function deleteCampaign(formData: FormData) {
  await requireViewer();
  const id = str(formData, "id");
  if (!id) throw new Error("Campaign id is required");

  await envSql((t) => ({
    text: `delete from ${t.campaigns} where id = $1`,
    params: [id],
  }));

  revalidateCampaign();
  redirect("/campaigns");
}

/**
 * Attach a planned communication from an asset. Copies subject/body so the
 * campaign keeps a snapshot even if the library asset changes later.
 * MVP channel is email; other channels are reserved for later senders.
 * Allowed after Ready to launch / lock.
 */
export async function addCampaignCommunication(formData: FormData) {
  await requireViewer();
  const campaignId = str(formData, "campaign_id");
  const assetId = str(formData, "asset_id");
  if (!campaignId) throw new Error("Campaign is required");
  if (!assetId) throw new Error("Select an asset");

  const channel = str(formData, "channel") || "email";
  if (channel !== "email") {
    throw new Error("Only email communications are available in this MVP");
  }

  await applyCampaignDateTransitions();
  const campaigns = await envSql<{ id: string }>((t) => ({
    text: `select id from ${t.campaigns} where id = $1`,
    params: [campaignId],
  }));
  if (!campaigns[0]) throw new Error("Campaign not found in this environment");

  const shared = sharedTables();
  const assets = await sql<Asset>(
    `select * from ${shared.assets} where id = $1`,
    [assetId],
  );
  const asset = assets[0];
  if (!asset) throw new Error("Asset not found");

  const scheduledOn = optionalDate(formData, "scheduled_on");
  const sortRows = await envSql<{ next: string }>((t) => ({
    text: `select coalesce(max(sort_order), 0) + 1 as next
           from ${t.campaign_communications}
           where campaign_id = $1`,
    params: [campaignId],
  }));

  await envSql((t) => ({
    text: `insert into ${t.campaign_communications}
      (id, campaign_id, asset_id, channel, name, subject, body, scheduled_on, sort_order)
     values ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
    params: [
      newId(),
      campaignId,
      asset.id,
      channel,
      asset.name,
      asset.subject,
      asset.body,
      scheduledOn,
      Number(sortRows[0]?.next ?? 1),
    ],
  }));

  await envSql((t) => ({
    text: `update ${t.campaigns} set updated_at = now() where id = $1`,
    params: [campaignId],
  }));

  revalidateCampaign(campaignId);
}

export async function updateCampaignCommunication(formData: FormData) {
  await requireViewer();
  const id = str(formData, "id");
  const campaignId = str(formData, "campaign_id");
  if (!id || !campaignId) throw new Error("Communication id is required");

  const scheduledOn = optionalDate(formData, "scheduled_on");

  await envSql((t) => ({
    text: `update ${t.campaign_communications} set
      scheduled_on = $3,
      updated_at = now()
     where id = $1 and campaign_id = $2`,
    params: [id, campaignId, scheduledOn],
  }));

  await envSql((t) => ({
    text: `update ${t.campaigns} set updated_at = now() where id = $1`,
    params: [campaignId],
  }));

  revalidateCampaign(campaignId);
}

export async function removeCampaignCommunication(formData: FormData) {
  await requireViewer();
  const id = str(formData, "id");
  const campaignId = str(formData, "campaign_id");
  if (!id || !campaignId) throw new Error("Communication id is required");

  await envSql((t) => ({
    text: `delete from ${t.campaign_communications}
           where id = $1 and campaign_id = $2`,
    params: [id, campaignId],
  }));

  await envSql((t) => ({
    text: `update ${t.campaigns} set updated_at = now() where id = $1`,
    params: [campaignId],
  }));

  revalidateCampaign(campaignId);
}

/** Placeholder recipient group — not sourced from CRM or any live list. */
export async function addCampaignRecipientGroup(formData: FormData) {
  await requireViewer();
  const campaignId = str(formData, "campaign_id");
  if (!campaignId) throw new Error("Campaign is required");

  await assertRecipientGroupsUnlocked(campaignId);

  const name = str(formData, "name") || "Untitled group";
  const description = str(formData, "description");

  const sortRows = await envSql<{ next: string }>((t) => ({
    text: `select coalesce(max(sort_order), 0) + 1 as next
           from ${t.campaign_recipient_groups}
           where campaign_id = $1`,
    params: [campaignId],
  }));

  await envSql((t) => ({
    text: `insert into ${t.campaign_recipient_groups}
      (id, campaign_id, name, description, source_kind, sort_order)
     values ($1, $2, $3, $4, 'placeholder', $5)`,
    params: [newId(), campaignId, name, description, Number(sortRows[0]?.next ?? 1)],
  }));

  await envSql((t) => ({
    text: `update ${t.campaigns} set updated_at = now() where id = $1`,
    params: [campaignId],
  }));

  revalidateCampaign(campaignId);
}

export async function removeCampaignRecipientGroup(formData: FormData) {
  await requireViewer();
  const id = str(formData, "id");
  const campaignId = str(formData, "campaign_id");
  if (!id || !campaignId) throw new Error("Recipient group id is required");

  await assertRecipientGroupsUnlocked(campaignId);

  await envSql((t) => ({
    text: `delete from ${t.campaign_recipient_groups}
           where id = $1 and campaign_id = $2`,
    params: [id, campaignId],
  }));

  await envSql((t) => ({
    text: `update ${t.campaigns} set updated_at = now() where id = $1`,
    params: [campaignId],
  }));

  revalidateCampaign(campaignId);
}
