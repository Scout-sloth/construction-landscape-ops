"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireViewer } from "@/lib/auth";
import { newId } from "@/lib/db";
import { envSql } from "@/lib/repo";
import type { CampaignChannel, CampaignStatus } from "@/lib/types";

function str(formData: FormData, key: string): string {
  return String(formData.get(key) ?? "").trim();
}

export async function createCampaign(formData: FormData) {
  const viewer = await requireViewer();
  const id = newId();
  await envSql((t) => ({
    text: `insert into ${t.campaigns}
      (id, name, channel, budget, start_date, end_date, status, notes, created_by)
     values ($1,$2,$3,$4,$5,$6,$7,$8,$9)`,
    params: [
      id,
      str(formData, "name") || "Untitled campaign",
      (str(formData, "channel") as CampaignChannel) || "other",
      Number(str(formData, "budget") || 0),
      str(formData, "start_date") || null,
      str(formData, "end_date") || null,
      (str(formData, "status") as CampaignStatus) || "draft",
      str(formData, "notes"),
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
      name = $2, channel = $3, budget = $4, start_date = $5, end_date = $6,
      status = $7, notes = $8, updated_at = now()
     where id = $1`,
    params: [
      id,
      str(formData, "name"),
      str(formData, "channel"),
      Number(str(formData, "budget") || 0),
      str(formData, "start_date") || null,
      str(formData, "end_date") || null,
      str(formData, "status"),
      str(formData, "notes"),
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
