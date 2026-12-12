"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireViewer } from "@/lib/auth";
import { newId, sql } from "@/lib/db";
import { getActiveEnvironment } from "@/lib/environment";
import type { CampaignChannel, CampaignStatus } from "@/lib/types";

function str(formData: FormData, key: string): string {
  return String(formData.get(key) ?? "").trim();
}

export async function createCampaign(formData: FormData) {
  const viewer = await requireViewer();
  const environment = await getActiveEnvironment();
  const id = newId();
  await sql(
    `insert into campaigns
      (id, name, channel, budget, start_date, end_date, status, notes, environment, created_by)
     values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)`,
    [
      id,
      str(formData, "name") || "Untitled campaign",
      (str(formData, "channel") as CampaignChannel) || "other",
      Number(str(formData, "budget") || 0),
      str(formData, "start_date") || null,
      str(formData, "end_date") || null,
      (str(formData, "status") as CampaignStatus) || "draft",
      str(formData, "notes"),
      environment,
      viewer.sub,
    ],
  );
  revalidatePath("/");
  revalidatePath("/campaigns");
  redirect(`/campaigns/${id}`);
}

export async function updateCampaign(formData: FormData) {
  await requireViewer();
  const environment = await getActiveEnvironment();
  const id = str(formData, "id");
  await sql(
    `update campaigns set
      name = $2, channel = $3, budget = $4, start_date = $5, end_date = $6,
      status = $7, notes = $8, updated_at = now()
     where id = $1 and environment = $9`,
    [
      id,
      str(formData, "name"),
      str(formData, "channel"),
      Number(str(formData, "budget") || 0),
      str(formData, "start_date") || null,
      str(formData, "end_date") || null,
      str(formData, "status"),
      str(formData, "notes"),
      environment,
    ],
  );
  revalidatePath("/");
  revalidatePath("/campaigns");
  revalidatePath(`/campaigns/${id}`);
}

export async function attachLeadToCampaign(formData: FormData) {
  await requireViewer();
  const environment = await getActiveEnvironment();
  const campaignId = str(formData, "campaign_id");
  const contactId = str(formData, "contact_id");

  const campaign = await sql<{ id: string }>(
    `select id from campaigns where id = $1 and environment = $2`,
    [campaignId, environment],
  );
  if (!campaign[0]) throw new Error("Campaign not found in this environment");

  await sql(
    `update contacts
     set campaign_id = $2, updated_at = now()
     where id = $1 and environment = $3`,
    [contactId, campaignId, environment],
  );
  revalidatePath("/campaigns");
  revalidatePath(`/campaigns/${campaignId}`);
  revalidatePath("/crm");
  revalidatePath(`/crm/${contactId}`);
}
