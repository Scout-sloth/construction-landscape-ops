"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireViewer } from "@/lib/auth";
import { seedNewCampaignStages } from "@/lib/campaign-stages";
import { newId } from "@/lib/db";
import { envSql, sharedTables, sql } from "@/lib/repo";
import type {
  CampaignChannel,
  CampaignStageKey,
  CampaignStatus,
} from "@/lib/types";
import { normalizeChannels } from "@/lib/types";

function str(formData: FormData, key: string): string {
  return String(formData.get(key) ?? "").trim();
}

function parseChannels(formData: FormData): CampaignChannel[] {
  const selected = formData
    .getAll("channels")
    .map((value) => String(value).trim())
    .filter((value): value is CampaignChannel => value === "email" || value === "sms");
  // MVP: email is the only working channel; always include it when nothing valid is sent.
  const channels = selected.includes("email")
    ? selected
    : (["email", ...selected] as CampaignChannel[]);
  return Array.from(new Set(channels));
}

function dateOrNull(value: string): string | null {
  return value || null;
}

function revalidateCampaign(id: string) {
  revalidatePath("/");
  revalidatePath("/campaigns");
  revalidatePath(`/campaigns/${id}`);
}

export async function createCampaign(formData: FormData) {
  const viewer = await requireViewer();
  const id = newId();
  const templateId = str(formData, "template_id");
  const shared = sharedTables();

  let name = str(formData, "name");
  let channels: CampaignChannel[] = ["email"];
  let budget = 0;
  let notes = "";
  let messageSubject = "";
  let messageBody = "";
  const startDate = dateOrNull(str(formData, "start_date"));
  const endDate = dateOrNull(str(formData, "end_date"));

  if (templateId) {
    const templates = await sql<{
      name: string;
      channels: CampaignChannel[] | string;
      budget: string | number;
      notes: string;
      message_subject: string;
      message_body: string;
    }>(
      `select name, channels, budget, notes, message_subject, message_body
       from ${shared.campaign_templates}
       where id = $1`,
      [templateId],
    );
    const template = templates[0];
    if (template) {
      if (!name) name = template.name;
      channels = normalizeChannels(template.channels);
      budget = Number(template.budget) || 0;
      notes = template.notes;
      messageSubject = template.message_subject;
      messageBody = template.message_body;
    }
  }

  await envSql((t) => ({
    text: `insert into ${t.campaigns}
      (id, name, channels, budget, start_date, outreach_scheduled_on, end_date,
       status, notes, message_subject, message_body, created_by)
     values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)`,
    params: [
      id,
      name || "Untitled campaign",
      channels,
      budget,
      startDate,
      null,
      endDate,
      "draft" satisfies CampaignStatus,
      notes,
      messageSubject,
      messageBody,
      viewer.sub,
    ],
  }));

  await seedNewCampaignStages(id);
  revalidateCampaign(id);
  redirect(`/campaigns/${id}`);
}

export async function createCampaignTemplate(formData: FormData) {
  const viewer = await requireViewer();
  const shared = sharedTables();
  const id = newId();
  const name = str(formData, "name") || "Untitled template";

  await sql(
    `insert into ${shared.campaign_templates}
      (id, name, channels, budget, notes, message_subject, message_body, created_by)
     values ($1, $2, $3, $4, $5, $6, $7, $8)`,
    [
      id,
      name,
      parseChannels(formData),
      Number(str(formData, "budget") || 0),
      str(formData, "notes"),
      str(formData, "message_subject"),
      str(formData, "message_body"),
      viewer.sub,
    ],
  );

  revalidatePath("/campaigns");
  revalidatePath("/campaigns/templates/new");
  redirect("/campaigns");
}

export async function updateCampaignDefinition(formData: FormData) {
  await requireViewer();
  const id = str(formData, "id");
  await envSql((t) => ({
    text: `update ${t.campaigns} set
      name = $2,
      budget = $3,
      start_date = $4,
      end_date = $5,
      notes = $6,
      updated_at = now()
     where id = $1`,
    params: [
      id,
      str(formData, "name") || "Untitled campaign",
      Number(str(formData, "budget") || 0),
      dateOrNull(str(formData, "start_date")),
      dateOrNull(str(formData, "end_date")),
      str(formData, "notes"),
    ],
  }));
  revalidateCampaign(id);
}

export async function applyCampaignTemplate(formData: FormData) {
  await requireViewer();
  const id = str(formData, "id");
  const templateId = str(formData, "template_id");
  if (!templateId) throw new Error("Select a template");

  const shared = sharedTables();
  const templates = await sql<{
    name: string;
    channels: CampaignChannel[] | string;
    budget: string | number;
    notes: string;
    message_subject: string;
    message_body: string;
  }>(
    `select name, channels, budget, notes, message_subject, message_body
     from ${shared.campaign_templates}
     where id = $1`,
    [templateId],
  );
  const template = templates[0];
  if (!template) throw new Error("Template not found");

  const keepName = str(formData, "keep_name") === "1";
  await envSql((t) => ({
    text: `update ${t.campaigns} set
      name = case when $2 = 1 then name else $3 end,
      channels = $4,
      budget = $5,
      notes = $6,
      message_subject = $7,
      message_body = $8,
      updated_at = now()
     where id = $1`,
    params: [
      id,
      keepName ? 1 : 0,
      template.name,
      normalizeChannels(template.channels),
      Number(template.budget) || 0,
      template.notes,
      template.message_subject,
      template.message_body,
    ],
  }));
  revalidateCampaign(id);
}

export async function updateCampaignChannels(formData: FormData) {
  await requireViewer();
  const id = str(formData, "id");
  await envSql((t) => ({
    text: `update ${t.campaigns} set
      channels = $2,
      outreach_scheduled_on = $3,
      message_subject = $4,
      message_body = $5,
      updated_at = now()
     where id = $1`,
    params: [
      id,
      parseChannels(formData),
      dateOrNull(str(formData, "outreach_scheduled_on")),
      str(formData, "message_subject"),
      str(formData, "message_body"),
    ],
  }));
  revalidateCampaign(id);
}

/** @deprecated Prefer stage-specific updates; kept for any legacy forms. */
export async function updateCampaign(formData: FormData) {
  await requireViewer();
  const id = str(formData, "id");
  await envSql((t) => ({
    text: `update ${t.campaigns} set
      name = $2,
      channels = $3,
      budget = $4,
      start_date = $5,
      outreach_scheduled_on = $6,
      end_date = $7,
      status = $8,
      notes = $9,
      message_subject = $10,
      message_body = $11,
      updated_at = now()
     where id = $1`,
    params: [
      id,
      str(formData, "name"),
      parseChannels(formData),
      Number(str(formData, "budget") || 0),
      dateOrNull(str(formData, "start_date")),
      dateOrNull(str(formData, "outreach_scheduled_on")),
      dateOrNull(str(formData, "end_date")),
      str(formData, "status"),
      str(formData, "notes"),
      str(formData, "message_subject"),
      str(formData, "message_body"),
    ],
  }));
  revalidateCampaign(id);
}

export async function advanceCampaignStage(formData: FormData) {
  await requireViewer();
  const campaignId = str(formData, "campaign_id");
  const stageId = str(formData, "stage_id");

  const stages = await envSql<{
    id: string;
    stage_key: CampaignStageKey;
    status: string;
  }>((t) => ({
    text: `select id, stage_key, status from ${t.campaign_stages}
           where id = $1 and campaign_id = $2`,
    params: [stageId, campaignId],
  }));
  const stage = stages[0];
  if (!stage) throw new Error("Campaign stage not found");
  if (stage.status !== "active") {
    throw new Error("Only the active campaign stage can be completed");
  }

  await envSql((t) => ({
    text: `update ${t.campaign_stages}
           set status = 'done', completed_at = now()
           where id = $1 and campaign_id = $2`,
    params: [stageId, campaignId],
  }));

  if (stage.stage_key === "begin") {
    await envSql((t) => ({
      text: `update ${t.campaigns} set
        status = 'active',
        start_date = coalesce(start_date, current_date),
        updated_at = now()
       where id = $1`,
      params: [campaignId],
    }));
  }

  if (stage.stage_key === "conclude") {
    await envSql((t) => ({
      text: `update ${t.campaigns} set
        status = 'completed',
        end_date = coalesce(end_date, current_date),
        updated_at = now()
       where id = $1`,
      params: [campaignId],
    }));
  }

  const next = await envSql<{ id: string }>((t) => ({
    text: `select id from ${t.campaign_stages}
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
  }

  await envSql((t) => ({
    text: `update ${t.campaigns} set updated_at = now() where id = $1`,
    params: [campaignId],
  }));

  revalidateCampaign(campaignId);
}

export async function attachLeadToCampaign(formData: FormData) {
  await requireViewer();
  const campaignId = str(formData, "campaign_id");
  const contactId = str(formData, "contact_id");

  const campaign = await envSql<{ id: string }>((t) => ({
    text: `select id from ${t.campaigns} where id = $1`,
    params: [campaignId],
  }));
  if (!campaign[0]) throw new Error("Campaign not found in this environment");

  await envSql((t) => ({
    text: `update ${t.contacts}
           set campaign_id = $2, updated_at = now()
           where id = $1`,
    params: [contactId, campaignId],
  }));
  revalidatePath("/campaigns");
  revalidatePath(`/campaigns/${campaignId}`);
  revalidatePath("/crm");
  revalidatePath(`/crm/${contactId}`);
}

export async function recordCampaignResponse(formData: FormData) {
  const viewer = await requireViewer();
  const campaignId = str(formData, "campaign_id");
  const contactId = str(formData, "contact_id") || null;
  const note = str(formData, "note") || "Response received";

  const campaign = await envSql<{ id: string }>((t) => ({
    text: `select id from ${t.campaigns} where id = $1`,
    params: [campaignId],
  }));
  if (!campaign[0]) throw new Error("Campaign not found in this environment");

  if (contactId) {
    const contacts = await envSql<{ id: string }>((t) => ({
      text: `select id from ${t.contacts} where id = $1`,
      params: [contactId],
    }));
    if (!contacts[0]) throw new Error("Contact not found in this environment");
  }

  const responseId = newId();
  await envSql((t) => ({
    text: `insert into ${t.campaign_responses}
      (id, campaign_id, contact_id, note, recorded_by)
     values ($1, $2, $3, $4, $5)`,
    params: [responseId, campaignId, contactId, note, viewer.sub],
  }));

  await envSql((t) => ({
    text: `update ${t.campaigns}
           set responses_received = responses_received + 1,
               updated_at = now()
           where id = $1`,
    params: [campaignId],
  }));

  if (contactId) {
    await envSql((t) => ({
      text: `insert into ${t.contact_interactions}
        (id, contact_id, type, occurred_at, summary, created_by)
       values ($1, $2, 'note', now(), $3, $4)`,
      params: [
        newId(),
        contactId,
        `Campaign response: ${note}`,
        viewer.sub,
      ],
    }));
    revalidatePath(`/crm/${contactId}`);
  }

  revalidateCampaign(campaignId);
}

export async function saveCampaignAsTemplate(formData: FormData) {
  const viewer = await requireViewer();
  const campaignId = str(formData, "campaign_id");
  const templateName = str(formData, "template_name");

  const campaigns = await envSql<{
    name: string;
    channels: CampaignChannel[] | string;
    budget: string | number;
    notes: string;
    message_subject: string;
    message_body: string;
  }>((t) => ({
    text: `select name, channels, budget, notes, message_subject, message_body
           from ${t.campaigns}
           where id = $1`,
    params: [campaignId],
  }));
  const campaign = campaigns[0];
  if (!campaign) throw new Error("Campaign not found in this environment");

  const shared = sharedTables();
  const id = newId();
  await sql(
    `insert into ${shared.campaign_templates}
      (id, name, channels, budget, notes, message_subject, message_body, created_by)
     values ($1, $2, $3, $4, $5, $6, $7, $8)`,
    [
      id,
      templateName || `${campaign.name} template`,
      normalizeChannels(campaign.channels),
      Number(campaign.budget) || 0,
      campaign.notes,
      campaign.message_subject,
      campaign.message_body,
      viewer.sub,
    ],
  );

  revalidatePath("/campaigns");
  revalidatePath("/campaigns/templates/new");
  revalidatePath(`/campaigns/${campaignId}`);
}
