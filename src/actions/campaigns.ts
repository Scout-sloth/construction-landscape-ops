"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireViewer } from "@/lib/auth";
import {
  applyCampaignDateTransitions,
  ensureCampaignStages,
  isCampaignAudienceLocked,
  isCampaignCommunicationsLocked,
  isCampaignDetailsLocked,
  isCampaignEndDateLocked,
  statusForActiveStage,
} from "@/lib/campaign-lifecycle";
import { newId } from "@/lib/db";
import { dateInputValue } from "@/lib/format";
import { envSql, sharedTables, sql } from "@/lib/repo";
import type {
  Asset,
  Campaign,
  CampaignStage,
  CampaignStageKey,
} from "@/lib/types";
import { CAMPAIGN_STAGE_DEFS } from "@/lib/types";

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

/** Normalize Postgres `date` / Date / ISO string to YYYY-MM-DD (never locale String slice). */
function calendarDate(
  value: string | Date | null | undefined,
): string | null {
  const ymd = dateInputValue(value);
  return ymd || null;
}

function redirectCampaignStageError(campaignId: string, reason: string): never {
  redirect(`/campaigns/${campaignId}?stage=error&reason=${reason}`);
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

async function listStagesForCampaign(
  campaignId: string,
): Promise<CampaignStage[]> {
  return envSql<CampaignStage>((t) => ({
    text: `select * from ${t.campaign_stages}
           where campaign_id = $1
           order by sort_order asc`,
    params: [campaignId],
  }));
}

async function seedStagesOnCreate(campaignId: string) {
  for (const [index, def] of CAMPAIGN_STAGE_DEFS.entries()) {
    await envSql((t) => ({
      text: `insert into ${t.campaign_stages}
        (id, campaign_id, stage_key, name, sort_order, status, checklist)
       values ($1, $2, $3, $4, $5, $6, $7)`,
      params: [
        newId(),
        campaignId,
        def.key,
        def.name,
        def.sort_order,
        index === 0 ? "active" : "pending",
        def.checklist,
      ],
    }));
  }
}

export async function createCampaign(formData: FormData) {
  const viewer = await requireViewer();
  const id = newId();
  const name = str(formData, "name") || "Untitled campaign";
  const startDate = optionalDate(formData, "start_date");
  const endDate = optionalDate(formData, "end_date");
  if (!startDate || !endDate) {
    throw new Error("Proposed start and end dates are required");
  }
  if (endDate < startDate) {
    throw new Error("End date must be on or after start date");
  }

  await envSql((t) => ({
    text: `insert into ${t.campaigns}
      (id, name, status, start_date, end_date, notes, created_by)
     values ($1, $2, 'planning', $3, $4, $5, $6)`,
    params: [id, name, startDate, endDate, str(formData, "notes"), viewer.sub],
  }));

  await seedStagesOnCreate(id);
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

  await ensureCampaignStages(
    existing.environment,
    existing.id,
    existing.status,
  );
  const stages = await listStagesForCampaign(id);
  const detailsLocked = isCampaignDetailsLocked(stages);
  const endLocked = isCampaignEndDateLocked(stages);
  const existingStart = calendarDate(existing.start_date);
  const existingEnd = calendarDate(existing.end_date);

  const name = detailsLocked
    ? existing.name
    : str(formData, "name") || "Untitled campaign";
  const notes = detailsLocked ? existing.notes : str(formData, "notes");
  const startDate = detailsLocked
    ? existingStart
    : optionalDate(formData, "start_date");
  // Persist end_date as the same calendar field Define collects ("Proposed end").
  // After Define, never wipe a stored end date via an empty input.
  const submittedEnd = endLocked ? null : optionalDate(formData, "end_date");
  const endDate = endLocked
    ? existingEnd
    : submittedEnd ?? (detailsLocked ? existingEnd : null);

  if (startDate && endDate && endDate < startDate) {
    throw new Error("End date must be on or after start date");
  }

  await envSql((t) => ({
    text: `update ${t.campaigns} set
      name = $2,
      start_date = $3,
      end_date = $4,
      notes = $5,
      updated_at = now()
     where id = $1`,
    params: [id, name, startDate, endDate, notes],
  }));

  await applyCampaignDateTransitions();
  revalidateCampaign(id);
}

/**
 * Advance the active campaign stage (project-style Complete).
 * Closeout never advances — monitoring stays open.
 * Entering In flight sets status=active; entering Closeout sets monitoring.
 */
export async function advanceCampaignStage(formData: FormData) {
  await requireViewer();
  const campaignId = str(formData, "campaign_id");
  const stageId = str(formData, "stage_id");
  if (!campaignId || !stageId) throw new Error("Campaign stage is required");

  await applyCampaignDateTransitions();
  const campaign = await getCampaignRow(campaignId);
  if (!campaign) throw new Error("Campaign not found in this environment");

  await ensureCampaignStages(campaign.environment, campaign.id, campaign.status);

  const stages = await listStagesForCampaign(campaignId);
  const current = stages.find((s) => s.id === stageId);
  if (!current) throw new Error("Stage not found");
  if (current.status !== "active") {
    redirectCampaignStageError(campaignId, "not_active");
  }
  if (current.stage_key === "closeout") {
    redirectCampaignStageError(campaignId, "closeout_open");
  }

  const startDate = calendarDate(campaign.start_date);
  const endDate = calendarDate(campaign.end_date);

  if (current.stage_key === "define") {
    if (!campaign.name?.trim()) {
      redirectCampaignStageError(campaignId, "missing_name");
    }
    if (!startDate || !endDate) {
      redirectCampaignStageError(campaignId, "missing_dates");
    }
  }

  if (current.stage_key === "in_flight" && !endDate) {
    redirectCampaignStageError(campaignId, "missing_end_date");
  }

  await envSql((t) => ({
    text: `update ${t.campaign_stages}
           set status = 'done', completed_at = now()
           where id = $1 and campaign_id = $2`,
    params: [stageId, campaignId],
  }));

  const next = await envSql<{ id: string; stage_key: CampaignStageKey }>((t) => ({
    text: `select id, stage_key from ${t.campaign_stages}
           where campaign_id = $1 and status = 'pending'
           order by sort_order asc
           limit 1`,
    params: [campaignId],
  }));

  if (next[0]) {
    await envSql((t) => ({
      text: `update ${t.campaign_stages} set status = 'active' where id = $1`,
      params: [next[0].id],
    }));
    const nextStatus = statusForActiveStage(next[0].stage_key);
    await envSql((t) => ({
      text: `update ${t.campaigns}
             set status = $2, updated_at = now()
             where id = $1`,
      params: [campaignId, nextStatus],
    }));
  } else {
    await envSql((t) => ({
      text: `update ${t.campaigns} set updated_at = now() where id = $1`,
      params: [campaignId],
    }));
  }

  await applyCampaignDateTransitions();
  revalidateCampaign(campaignId);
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
 * Editable during Audience & communications and In flight.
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
  const campaign = await getCampaignRow(campaignId);
  if (!campaign) throw new Error("Campaign not found in this environment");
  await ensureCampaignStages(campaign.environment, campaign.id, campaign.status);
  const stages = await listStagesForCampaign(campaignId);
  if (isCampaignCommunicationsLocked(stages)) {
    throw new Error(
      "Communications are locked after leaving In flight",
    );
  }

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

  await applyCampaignDateTransitions();
  const campaign = await getCampaignRow(campaignId);
  if (!campaign) throw new Error("Campaign not found in this environment");
  await ensureCampaignStages(campaign.environment, campaign.id, campaign.status);
  const stages = await listStagesForCampaign(campaignId);
  if (isCampaignCommunicationsLocked(stages)) {
    throw new Error(
      "Communications are locked after leaving In flight",
    );
  }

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

  await applyCampaignDateTransitions();
  const campaign = await getCampaignRow(campaignId);
  if (!campaign) throw new Error("Campaign not found in this environment");
  await ensureCampaignStages(campaign.environment, campaign.id, campaign.status);
  const stages = await listStagesForCampaign(campaignId);
  if (isCampaignCommunicationsLocked(stages)) {
    throw new Error(
      "Communications are locked after leaving In flight",
    );
  }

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

  await applyCampaignDateTransitions();
  const campaign = await getCampaignRow(campaignId);
  if (!campaign) throw new Error("Campaign not found in this environment");
  await ensureCampaignStages(campaign.environment, campaign.id, campaign.status);
  const stages = await listStagesForCampaign(campaignId);
  if (isCampaignAudienceLocked(stages)) {
    throw new Error(
      "Recipient groups are locked after leaving Audience & communications",
    );
  }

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

  await applyCampaignDateTransitions();
  const campaign = await getCampaignRow(campaignId);
  if (!campaign) throw new Error("Campaign not found in this environment");
  await ensureCampaignStages(campaign.environment, campaign.id, campaign.status);
  const stages = await listStagesForCampaign(campaignId);
  if (isCampaignAudienceLocked(stages)) {
    throw new Error(
      "Recipient groups are locked after leaving Audience & communications",
    );
  }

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
