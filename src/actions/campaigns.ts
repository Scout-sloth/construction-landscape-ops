"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireViewer } from "@/lib/auth";
import { deliverCampaignEmails } from "@/lib/email/campaign-delivery";
import { recordCampaignCommunicationReply } from "@/lib/email/inbound-reply";
import {
  applyCampaignDateTransitions,
  ensureCampaignStages,
  isCampaignAdHocSendAllowed,
  isCampaignAudienceLocked,
  isCampaignCommunicationsEditable,
  isCampaignCommunicationsLocked,
  isCampaignEndDateLocked,
  isCampaignIdentityLocked,
  statusForActiveStage,
} from "@/lib/campaign-lifecycle";
import { processDueScheduledCampaignEmails } from "@/lib/campaign-scheduled-send";
import { resolveCampaignRecipients } from "@/lib/campaign-recipients";
import { newId } from "@/lib/db";
import { isEmailConfigured } from "@/lib/email";
import { dateInputValue, parsePacificDateTime } from "@/lib/format";
import { envSql, sharedTables, sql } from "@/lib/repo";
import type {
  Asset,
  Campaign,
  CampaignCommunication,
  CampaignCommunicationSendStatus,
  CampaignStage,
  CampaignStageKey,
} from "@/lib/types";
import { CAMPAIGN_STAGE_DEFS } from "@/lib/types";

function str(formData: FormData, key: string): string {
  return String(formData.get(key) ?? "").trim();
}

const YMD = /^\d{4}-\d{2}-\d{2}$/;

function isYmd(value: string | null | undefined): value is string {
  return !!value && YMD.test(value);
}

/**
 * Read a calendar date from the form. Empty → null (caller decides preserve vs require).
 * Invalid shapes return an error reason instead of throwing (avoids Next overlays).
 */
function readFormDate(
  formData: FormData,
  key: string,
): { value: string | null; error?: "invalid_date" } {
  const value = str(formData, key);
  if (!value) return { value: null };
  if (!YMD.test(value)) return { value: null, error: "invalid_date" };
  return { value };
}

/** Normalize Postgres `date` / Date / ISO string to YYYY-MM-DD (never locale String slice). */
function calendarDate(
  value: string | Date | null | undefined,
): string | null {
  const ymd = dateInputValue(value);
  return isYmd(ymd) ? ymd : null;
}

function redirectCampaignStageError(campaignId: string, reason: string): never {
  redirect(`/campaigns/${campaignId}?stage=error&reason=${reason}`);
}

function redirectCampaignSaveError(campaignId: string, reason: string): never {
  redirect(`/campaigns/${campaignId}?save=error&reason=${reason}`);
}

function redirectCampaignCommError(campaignId: string, reason: string): never {
  redirect(`/campaigns/${campaignId}?comm=error&reason=${reason}`);
}

function communicationsEditBlockReason(
  stages: Pick<CampaignStage, "stage_key" | "status" | "sort_order">[],
): string | null {
  if (isCampaignCommunicationsEditable(stages)) return null;
  if (isCampaignCommunicationsLocked(stages)) return "locked";
  return "not_ready";
}

function redirectCampaignAdHoc(
  campaignId: string,
  result: "sent" | "error",
  reason?: string,
): never {
  const params = new URLSearchParams({ adhoc: result });
  if (reason) params.set("reason", reason);
  redirect(`/campaigns/${campaignId}?${params.toString()}`);
}

function redirectCampaignReply(
  campaignId: string,
  result: "logged" | "error",
  reason?: string,
): never {
  const params = new URLSearchParams({ reply: result });
  if (reason) params.set("reason", reason);
  redirect(`/campaigns/${campaignId}?${params.toString()}`);
}

function redirectNewCampaignError(reason: string): never {
  redirect(`/campaigns/new?error=${reason}`);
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
  const startParsed = readFormDate(formData, "start_date");
  const endParsed = readFormDate(formData, "end_date");
  if (startParsed.error || endParsed.error) {
    redirectNewCampaignError("invalid_date");
  }
  const startDate = startParsed.value;
  const endDate = endParsed.value;
  if (!startDate || !endDate) {
    redirectNewCampaignError("missing_dates");
  }
  if (endDate < startDate) {
    redirectNewCampaignError("end_before_start");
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
  if (!id) redirect("/campaigns");

  await applyCampaignDateTransitions();
  const existing = await getCampaignRow(id);
  if (!existing) redirect("/campaigns");

  await ensureCampaignStages(
    existing.environment,
    existing.id,
    existing.status,
  );
  const stages = await listStagesForCampaign(id);
  const identityLocked = isCampaignIdentityLocked(stages);
  const endLocked = isCampaignEndDateLocked(stages);
  // Always normalize driver Date / ISO values before compare or persist.
  const existingStart = calendarDate(existing.start_date);
  const existingEnd = calendarDate(existing.end_date);

  const name = identityLocked
    ? existing.name
    : str(formData, "name") || "Untitled campaign";
  // Notes stay editable in every stage (Define through Closeout).
  const notes = str(formData, "notes");

  // Locked identity fields may omit start_date from the form (name=undefined on
  // the visible input). Never read form dates for locked fields — use stored.
  // Name/start stay editable through Audience; lock in In flight / Closeout.
  let startDate = existingStart;
  if (!identityLocked) {
    const parsed = readFormDate(formData, "start_date");
    if (parsed.error) redirectCampaignSaveError(id, "invalid_date");
    // Empty unlocked input must not invent a value; keep prior if present.
    startDate = parsed.value ?? existingStart;
  }

  // Persist end_date as the same calendar field Define collects ("Proposed end").
  // After Define / when omitted, never wipe a stored end date via an empty input.
  let endDate = existingEnd;
  if (!endLocked) {
    const parsed = readFormDate(formData, "end_date");
    if (parsed.error) redirectCampaignSaveError(id, "invalid_date");
    endDate = parsed.value ?? existingEnd;
  }

  if (isYmd(startDate) && isYmd(endDate) && endDate < startDate) {
    redirectCampaignSaveError(id, "end_before_start");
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
  redirect(`/campaigns/${id}`);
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

  // Due sends run while In flight is active, then closeout if the end date
  // has already passed. Completing Audience on a late campaign must not skip
  // due scheduled delivery.
  await processDueScheduledCampaignEmails();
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
  const blocked = communicationsEditBlockReason(stages);
  if (blocked) redirectCampaignCommError(campaignId, blocked);

  const shared = sharedTables();
  const assets = await sql<Asset>(
    `select * from ${shared.assets} where id = $1`,
    [assetId],
  );
  const asset = assets[0];
  if (!asset) throw new Error("Asset not found");

  const scheduledParsed = readFormDate(formData, "scheduled_on");
  if (scheduledParsed.error) {
    redirectCampaignSaveError(campaignId, "invalid_date");
  }
  const scheduledOn = scheduledParsed.value;
  const sortRows = await envSql<{ next: string }>((t) => ({
    text: `select coalesce(max(sort_order), 0) + 1 as next
           from ${t.campaign_communications}
           where campaign_id = $1`,
    params: [campaignId],
  }));

  await envSql((t) => ({
    text: `insert into ${t.campaign_communications}
      (id, campaign_id, asset_id, channel, name, subject, body, scheduled_on,
       intent, send_status, sort_order)
     values ($1, $2, $3, $4, $5, $6, $7, $8, 'scheduled', 'planned', $9)`,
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
  const blocked = communicationsEditBlockReason(stages);
  if (blocked) redirectCampaignCommError(campaignId, blocked);

  const scheduledParsed = readFormDate(formData, "scheduled_on");
  if (scheduledParsed.error) {
    redirectCampaignSaveError(campaignId, "invalid_date");
  }
  const scheduledOn = scheduledParsed.value;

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
  const blocked = communicationsEditBlockReason(stages);
  if (blocked) redirectCampaignCommError(campaignId, blocked);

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

export async function addCampaignSavedAudience(formData: FormData) {
  await requireViewer();
  const campaignId = str(formData, "campaign_id");
  const audienceId = str(formData, "audience_id");
  if (!campaignId || !audienceId) {
    throw new Error("Campaign and audience are required");
  }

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

  const audienceRows = await envSql<{
    id: string;
    name: string;
    description: string;
  }>((t) => ({
    text: `select id, name, description from ${t.audiences} where id = $1`,
    params: [audienceId],
  }));
  const audience = audienceRows[0];
  if (!audience) throw new Error("Audience not found in this environment");

  const sortRows = await envSql<{ next: string }>((t) => ({
    text: `select coalesce(max(sort_order), 0) + 1 as next
           from ${t.campaign_recipient_groups}
           where campaign_id = $1`,
    params: [campaignId],
  }));

  await envSql((t) => ({
    text: `insert into ${t.campaign_recipient_groups}
      (id, campaign_id, name, description, source_kind, audience_id, sort_order)
     values ($1, $2, $3, $4, 'audience', $5, $6)`,
    params: [
      newId(),
      campaignId,
      audience.name,
      audience.description,
      audience.id,
      Number(sortRows[0]?.next ?? 1),
    ],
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

async function markCommunicationSend(
  campaignId: string,
  communicationId: string,
  status: CampaignCommunicationSendStatus,
  result: string,
  sentAt: string | null,
) {
  await envSql((t) => ({
    text: `update ${t.campaign_communications} set
      send_status = $3,
      send_result = $4,
      sent_at = $5,
      updated_at = now()
     where id = $1 and campaign_id = $2`,
    params: [communicationId, campaignId, status, result, sentAt],
  }));
  await envSql((t) => ({
    text: `update ${t.campaigns} set updated_at = now() where id = $1`,
    params: [campaignId],
  }));
}

/**
 * Create and attempt to send an ad hoc email while In flight.
 * Uses Resend when recipient groups resolve to contact emails; otherwise
 * records blocked_placeholder (audience is still placeholder-sourced).
 */
export async function sendCampaignAdHocCommunication(formData: FormData) {
  const viewer = await requireViewer();
  const campaignId = str(formData, "campaign_id");
  if (!campaignId) throw new Error("Campaign is required");

  await applyCampaignDateTransitions();
  const campaign = await getCampaignRow(campaignId);
  if (!campaign) throw new Error("Campaign not found in this environment");
  await ensureCampaignStages(campaign.environment, campaign.id, campaign.status);
  const stages = await listStagesForCampaign(campaignId);
  if (!isCampaignAdHocSendAllowed(stages)) {
    redirectCampaignAdHoc(campaignId, "error", "not_in_flight");
  }

  const existingId = str(formData, "id");
  let communicationId = existingId;
  let subject = str(formData, "subject");
  let body = str(formData, "body");
  let name = str(formData, "name");
  let assetId: string | null = str(formData, "asset_id") || null;

  if (existingId) {
    const rows = await envSql<CampaignCommunication>((t) => ({
      text: `select * from ${t.campaign_communications}
             where id = $1 and campaign_id = $2`,
      params: [existingId, campaignId],
    }));
    const existing = rows[0];
    if (!existing) throw new Error("Communication not found");
    if (existing.intent !== "ad_hoc") {
      redirectCampaignAdHoc(campaignId, "error", "not_ad_hoc");
    }
    subject = subject || existing.subject;
    body = body || existing.body;
    name = name || existing.name;
    assetId = existing.asset_id;
  } else {
    if (assetId) {
      const shared = sharedTables();
      const assets = await sql<Asset>(
        `select * from ${shared.assets} where id = $1`,
        [assetId],
      );
      const asset = assets[0];
      if (!asset) throw new Error("Asset not found");
      subject = subject || asset.subject;
      body = body || asset.body;
      name = name || asset.name;
    }

    if (!subject || !body) {
      redirectCampaignAdHoc(campaignId, "error", "missing_fields");
    }

    const sortRows = await envSql<{ next: string }>((t) => ({
      text: `select coalesce(max(sort_order), 0) + 1 as next
             from ${t.campaign_communications}
             where campaign_id = $1`,
      params: [campaignId],
    }));

    communicationId = newId();
    await envSql((t) => ({
      text: `insert into ${t.campaign_communications}
        (id, campaign_id, asset_id, channel, name, subject, body, scheduled_on,
         intent, send_status, send_result, sort_order)
       values ($1, $2, $3, 'email', $4, $5, $6, null,
               'ad_hoc', 'planned', '', $7)`,
      params: [
        communicationId,
        campaignId,
        assetId,
        name || "Ad hoc email",
        subject,
        body,
        Number(sortRows[0]?.next ?? 1),
      ],
    }));
  }

  if (!subject || !body) {
    redirectCampaignAdHoc(campaignId, "error", "missing_fields");
  }

  const resolution = await resolveCampaignRecipients(campaignId);
  if (resolution.recipients.length === 0) {
    const resultMessage =
      resolution.reason === "no_groups"
        ? "No recipient groups on this campaign. Ad hoc compose saved; audience sourcing is still placeholder — no emails to deliver."
        : resolution.reason === "placeholder"
          ? `Recipient groups (${resolution.groupCount}) are still placeholders with no CRM emails. Ad hoc compose saved; delivery waits on real audience sourcing.`
          : "Recipient groups did not resolve any emails. Ad hoc compose saved without delivery.";
    await markCommunicationSend(
      campaignId,
      communicationId,
      "blocked_placeholder",
      resultMessage,
      null,
    );
    revalidateCampaign(campaignId);
    redirectCampaignAdHoc(campaignId, "error", "placeholder");
  }

  if (!isEmailConfigured()) {
    await markCommunicationSend(
      campaignId,
      communicationId,
      "failed",
      "Email is not configured (RESEND_API_KEY / RESEND_FROM). Ad hoc compose saved.",
      null,
    );
    revalidateCampaign(campaignId);
    redirectCampaignAdHoc(campaignId, "error", "not_configured");
  }

  const blast = await deliverCampaignEmails({
    recipients: resolution.recipients,
    subject,
    body,
    createdBy: viewer.sub,
    environment: campaign.environment,
    communicationId,
  });

  if (blast.sent > 0 && blast.failed === 0) {
    await markCommunicationSend(
      campaignId,
      communicationId,
      "sent",
      `Sent to ${blast.sent} recipient${blast.sent === 1 ? "" : "s"} via Resend.`,
      new Date().toISOString(),
    );
    revalidateCampaign(campaignId);
    redirectCampaignAdHoc(campaignId, "sent");
  }

  if (blast.sent > 0) {
    await markCommunicationSend(
      campaignId,
      communicationId,
      "partial",
      `Sent ${blast.sent}, failed ${blast.failed}, skipped ${blast.skipped}.`,
      new Date().toISOString(),
    );
    revalidateCampaign(campaignId);
    redirectCampaignAdHoc(campaignId, "error", "partial");
  }

  await markCommunicationSend(
    campaignId,
    communicationId,
    "failed",
    `Send failed for all ${blast.failed} recipient${blast.failed === 1 ? "" : "s"}.`,
    null,
  );
  revalidateCampaign(campaignId);
  redirectCampaignAdHoc(campaignId, "error", "send_failed");
}

/**
 * Manual MVP: log an inbound reply under a communication (In flight / Closeout).
 * Upserts a CRM contact by email so the replier appears on the clients list.
 */
export async function logCampaignCommunicationReply(formData: FormData) {
  const viewer = await requireViewer();
  const campaignId = str(formData, "campaign_id");
  const communicationId = str(formData, "communication_id");
  if (!campaignId || !communicationId) {
    throw new Error("Campaign and communication are required");
  }

  await applyCampaignDateTransitions();
  const campaign = await getCampaignRow(campaignId);
  if (!campaign) throw new Error("Campaign not found in this environment");
  await ensureCampaignStages(campaign.environment, campaign.id, campaign.status);
  const stages = await listStagesForCampaign(campaignId);
  const activeKey = stages.find((s) => s.status === "active")?.stage_key;
  if (activeKey !== "in_flight" && activeKey !== "closeout") {
    redirectCampaignReply(campaignId, "error", "not_monitoring");
  }

  const fromEmail = str(formData, "from_email");
  if (!fromEmail) {
    redirectCampaignReply(campaignId, "error", "missing_email");
  }

  const occurredRaw = str(formData, "occurred_at");
  const occurredAt = occurredRaw
    ? parsePacificDateTime(occurredRaw)
    : new Date();

  const result = await recordCampaignCommunicationReply({
    communicationId,
    campaignId,
    fromEmail,
    fromName: str(formData, "from_name"),
    subject: str(formData, "subject"),
    body: str(formData, "body"),
    source: "manual",
    occurredAt,
    createdBy: viewer.sub,
  });

  if (!result.ok) {
    redirectCampaignReply(campaignId, "error", result.error);
  }

  revalidatePath("/crm");
  if (result.contact.id) {
    revalidatePath(`/crm/${result.contact.id}`);
  }
  revalidateCampaign(campaignId);
  redirectCampaignReply(campaignId, "logged");
}
