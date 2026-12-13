"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireViewer } from "@/lib/auth";
import { newId } from "@/lib/db";
import { envSql, sharedTables, sql } from "@/lib/repo";
import type { CampaignChannel, CampaignStatus } from "@/lib/types";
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

export async function createCampaign(formData: FormData) {
  const viewer = await requireViewer();
  const id = newId();
  const templateId = str(formData, "template_id");
  const shared = sharedTables();

  let name = str(formData, "name") || "Untitled campaign";
  let channels = parseChannels(formData);
  let budget = Number(str(formData, "budget") || 0);
  let notes = str(formData, "notes");
  let messageSubject = str(formData, "message_subject");
  let messageBody = str(formData, "message_body");
  let status = (str(formData, "status") as CampaignStatus) || "draft";
  let startDate = dateOrNull(str(formData, "start_date"));
  let outreachScheduledOn = dateOrNull(str(formData, "outreach_scheduled_on"));
  let endDate = dateOrNull(str(formData, "end_date"));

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
      if (!str(formData, "name")) name = template.name;
      if (formData.getAll("channels").length === 0) {
        channels = normalizeChannels(template.channels);
      }
      if (!str(formData, "budget")) budget = Number(template.budget) || 0;
      if (!notes) notes = template.notes;
      if (!messageSubject) messageSubject = template.message_subject;
      if (!messageBody) messageBody = template.message_body;
    }
  }

  await envSql((t) => ({
    text: `insert into ${t.campaigns}
      (id, name, channels, budget, start_date, outreach_scheduled_on, end_date,
       status, notes, message_subject, message_body, created_by)
     values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)`,
    params: [
      id,
      name,
      channels,
      budget,
      startDate,
      outreachScheduledOn,
      endDate,
      status,
      notes,
      messageSubject,
      messageBody,
      viewer.sub,
    ],
  }));
  revalidatePath("/");
  revalidatePath("/campaigns");
  redirect(`/campaigns/${id}`);
}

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
  revalidatePath("/");
  revalidatePath("/campaigns");
  revalidatePath(`/campaigns/${id}`);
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

  revalidatePath("/campaigns");
  revalidatePath(`/campaigns/${campaignId}`);
  revalidatePath("/");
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
  revalidatePath(`/campaigns/${campaignId}`);
}
