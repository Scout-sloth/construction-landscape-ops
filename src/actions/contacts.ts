"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireViewer } from "@/lib/auth";
import { newId, sql } from "@/lib/db";
import { getActiveEnvironment } from "@/lib/environment";
import { parsePacificDateTime } from "@/lib/format";
import type { ContactStatus, InteractionType, PipelineStage } from "@/lib/types";

const INTERACTION_TYPE_SET = new Set<InteractionType>([
  "call",
  "email",
  "note",
  "meeting",
]);

function str(formData: FormData, key: string): string {
  return String(formData.get(key) ?? "").trim();
}

async function assertCampaignInEnv(campaignId: string | null, environment: string) {
  if (!campaignId) return;
  const rows = await sql<{ id: string }>(
    `select id from campaigns where id = $1 and environment = $2`,
    [campaignId, environment],
  );
  if (!rows[0]) throw new Error("Campaign not found in this environment");
}

export async function createContact(formData: FormData) {
  const viewer = await requireViewer();
  const environment = await getActiveEnvironment();
  const id = newId();
  const campaignId = str(formData, "campaign_id") || null;
  await assertCampaignInEnv(campaignId, environment);
  await sql(
    `insert into contacts
      (id, name, company, email, phone, status, pipeline_stage, campaign_id, notes, environment, created_by)
     values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)`,
    [
      id,
      str(formData, "name") || "Untitled lead",
      str(formData, "company"),
      str(formData, "email"),
      str(formData, "phone"),
      (str(formData, "status") as ContactStatus) || "prospect",
      (str(formData, "pipeline_stage") as PipelineStage) || "new",
      campaignId,
      str(formData, "notes"),
      environment,
      viewer.sub,
    ],
  );
  revalidatePath("/");
  revalidatePath("/crm");
  if (campaignId) revalidatePath(`/campaigns/${campaignId}`);
  redirect(`/crm/${id}`);
}

export async function updateContactStage(formData: FormData) {
  await requireViewer();
  const environment = await getActiveEnvironment();
  const id = str(formData, "id");
  const stage = str(formData, "pipeline_stage") as PipelineStage;
  const status =
    stage === "won" ? "client" : stage === "lost" ? "inactive" : null;
  if (status) {
    await sql(
      `update contacts
       set pipeline_stage = $2, status = $3, updated_at = now()
       where id = $1 and environment = $4`,
      [id, stage, status, environment],
    );
  } else {
    await sql(
      `update contacts
       set pipeline_stage = $2, updated_at = now()
       where id = $1 and environment = $3`,
      [id, stage, environment],
    );
  }
  revalidatePath("/");
  revalidatePath("/crm");
  revalidatePath(`/crm/${id}`);
}

export async function updateContact(formData: FormData) {
  await requireViewer();
  const environment = await getActiveEnvironment();
  const id = str(formData, "id");
  const campaignId = str(formData, "campaign_id") || null;
  await assertCampaignInEnv(campaignId, environment);
  await sql(
    `update contacts set
      name = $2, company = $3, email = $4, phone = $5,
      status = $6, pipeline_stage = $7, campaign_id = $8, notes = $9,
      updated_at = now()
     where id = $1 and environment = $10`,
    [
      id,
      str(formData, "name"),
      str(formData, "company"),
      str(formData, "email"),
      str(formData, "phone"),
      str(formData, "status"),
      str(formData, "pipeline_stage"),
      campaignId,
      str(formData, "notes"),
      environment,
    ],
  );
  revalidatePath("/");
  revalidatePath("/crm");
  revalidatePath(`/crm/${id}`);
}

export async function createInteraction(formData: FormData) {
  const viewer = await requireViewer();
  const environment = await getActiveEnvironment();
  const contactId = str(formData, "contact_id");
  if (!contactId) throw new Error("Contact is required");

  const contact = await sql<{ id: string }>(
    `select id from contacts where id = $1 and environment = $2`,
    [contactId, environment],
  );
  if (!contact[0]) throw new Error("Contact not found in this environment");

  const typeRaw = str(formData, "type") as InteractionType;
  const type = INTERACTION_TYPE_SET.has(typeRaw) ? typeRaw : "note";
  const occurredRaw = str(formData, "occurred_at");
  const occurredAt = occurredRaw ? parsePacificDateTime(occurredRaw) : new Date();

  await sql(
    `insert into contact_interactions
      (id, contact_id, type, occurred_at, summary, created_by)
     values ($1,$2,$3,$4,$5,$6)`,
    [
      newId(),
      contactId,
      type,
      occurredAt.toISOString(),
      str(formData, "summary") || "Logged interaction",
      viewer.sub,
    ],
  );
  revalidatePath("/crm");
  revalidatePath(`/crm/${contactId}`);
}

export async function createFollowUp(formData: FormData) {
  const viewer = await requireViewer();
  const environment = await getActiveEnvironment();
  const contactId = str(formData, "contact_id") || null;
  const projectId = str(formData, "project_id") || null;

  if (contactId) {
    const contact = await sql<{ id: string }>(
      `select id from contacts where id = $1 and environment = $2`,
      [contactId, environment],
    );
    if (!contact[0]) throw new Error("Contact not found in this environment");
  }
  if (projectId) {
    const project = await sql<{ id: string }>(
      `select id from projects where id = $1 and environment = $2`,
      [projectId, environment],
    );
    if (!project[0]) throw new Error("Project not found in this environment");
  }

  await sql(
    `insert into follow_ups
      (id, contact_id, project_id, title, due_at, status, environment, created_by)
     values ($1,$2,$3,$4,$5,'open',$6,$7)`,
    [
      newId(),
      contactId,
      projectId,
      str(formData, "title") || "Follow up",
      str(formData, "due_at") || null,
      environment,
      viewer.sub,
    ],
  );
  revalidatePath("/");
  if (contactId) {
    revalidatePath("/crm");
    revalidatePath(`/crm/${contactId}`);
  }
  if (projectId) {
    revalidatePath("/projects");
    revalidatePath(`/projects/${projectId}`);
  }
}

export async function completeFollowUp(formData: FormData) {
  await requireViewer();
  const environment = await getActiveEnvironment();
  const id = str(formData, "id");
  const rows = await sql<{ contact_id: string | null; project_id: string | null }>(
    `select contact_id, project_id from follow_ups
     where id = $1 and environment = $2`,
    [id, environment],
  );
  await sql(
    `update follow_ups
     set status = 'done'
     where id = $1 and status = 'open' and environment = $2`,
    [id, environment],
  );
  revalidatePath("/");
  revalidatePath("/crm");
  revalidatePath("/projects");
  const followUp = rows[0];
  if (followUp?.contact_id) revalidatePath(`/crm/${followUp.contact_id}`);
  if (followUp?.project_id) revalidatePath(`/projects/${followUp.project_id}`);
}

export async function convertContactToProject(formData: FormData) {
  const viewer = await requireViewer();
  const environment = await getActiveEnvironment();
  const contactId = str(formData, "contact_id");
  const templateId = str(formData, "template_id");
  const projectName = str(formData, "name") || "New project";
  const address = str(formData, "address");

  const contactRows = await sql<{ name: string; company: string }>(
    `select name, company from contacts where id = $1 and environment = $2`,
    [contactId, environment],
  );
  const contact = contactRows[0];
  if (!contact) throw new Error("Contact not found");

  const projectId = newId();
  await sql(
    `insert into projects
      (id, name, contact_id, template_id, address, notes, environment, created_by)
     values ($1,$2,$3,$4,$5,$6,$7,$8)`,
    [
      projectId,
      projectName || `${contact.company || contact.name} job`,
      contactId,
      templateId || null,
      address,
      "Converted from CRM pipeline",
      environment,
      viewer.sub,
    ],
  );

  if (templateId) {
    const stages = await sql<{ name: string; sort_order: number; checklist: string }>(
      `select name, sort_order, checklist from workflow_template_stages
       where template_id = $1 order by sort_order`,
      [templateId],
    );
    for (const [index, stage] of stages.entries()) {
      await sql(
        `insert into project_stages
          (id, project_id, name, sort_order, status, checklist)
         values ($1,$2,$3,$4,$5,$6)`,
        [
          newId(),
          projectId,
          stage.name,
          stage.sort_order,
          index === 0 ? "active" : "pending",
          stage.checklist,
        ],
      );
    }
  }

  await sql(
    `update contacts
     set status = 'client', pipeline_stage = 'won', updated_at = now()
     where id = $1 and environment = $2`,
    [contactId, environment],
  );

  revalidatePath("/");
  revalidatePath("/crm");
  revalidatePath(`/crm/${contactId}`);
  revalidatePath("/projects");
  revalidatePath(`/projects/${projectId}`);
  redirect(`/projects/${projectId}`);
}
