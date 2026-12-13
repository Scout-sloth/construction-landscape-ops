import { toCsv } from "../csv";
import { getActiveEnvironment } from "../environment";
import { envSql, sharedTables } from "../repo";
import { ensureSeedData } from "../seed";
import type { AppEnvironment } from "../types";

export type ExportDataset = "clients" | "projects" | "campaigns";

export const EXPORT_DATASETS: ExportDataset[] = [
  "clients",
  "projects",
  "campaigns",
];

export function isExportDataset(value: string): value is ExportDataset {
  return (EXPORT_DATASETS as string[]).includes(value);
}

type ClientInteractionExportRow = {
  environment: AppEnvironment;
  client_id: string;
  client_name: string;
  company: string;
  email: string;
  phone: string;
  status: string;
  pipeline_stage: string;
  campaign_name: string | null;
  client_notes: string;
  client_created_at: string;
  client_updated_at: string;
  interaction_id: string | null;
  interaction_type: string | null;
  occurred_at: string | null;
  interaction_summary: string | null;
  interaction_created_by: string | null;
  interaction_created_at: string | null;
};

type ProjectExportRow = {
  environment: AppEnvironment;
  id: string;
  name: string;
  contact_name: string | null;
  template_name: string | null;
  status: string;
  address: string;
  notes: string;
  active_stage: string | null;
  created_by: string;
  created_at: string;
  updated_at: string;
};

type CampaignExportRow = {
  environment: AppEnvironment;
  id: string;
  name: string;
  channels: string[] | string;
  budget: string | number;
  start_date: string | null;
  outreach_scheduled_on: string | null;
  end_date: string | null;
  status: string;
  notes: string;
  emails_sent: number;
  responses_received: number;
  lead_count: number;
  created_by: string;
  created_at: string;
  updated_at: string;
};

/**
 * Clients plus interaction history for the active session environment only
 * (liveuser → live schema, sandboxuser → sandbox schema).
 * One row per interaction; clients with no interactions still appear once.
 */
export async function exportClientInteractionRows() {
  await ensureSeedData();
  return envSql<ClientInteractionExportRow>((t, environment) => ({
    text: `select
             $1::text as environment,
             c.id as client_id,
             c.name as client_name,
             c.company,
             c.email,
             c.phone,
             c.status,
             c.pipeline_stage,
             cam.name as campaign_name,
             c.notes as client_notes,
             c.created_at as client_created_at,
             c.updated_at as client_updated_at,
             i.id as interaction_id,
             i.type as interaction_type,
             i.occurred_at,
             i.summary as interaction_summary,
             i.created_by as interaction_created_by,
             i.created_at as interaction_created_at
           from ${t.contacts} c
           left join ${t.campaigns} cam on cam.id = c.campaign_id
           left join ${t.contact_interactions} i on i.contact_id = c.id
           order by c.name asc, i.occurred_at desc nulls last, i.created_at desc nulls last`,
    params: [environment],
  }));
}

/** Projects for the active session environment only. */
export async function exportProjectRows() {
  await ensureSeedData();
  const shared = sharedTables();
  return envSql<ProjectExportRow>((t, environment) => ({
    text: `select
             $1::text as environment,
             p.id,
             p.name,
             ct.name as contact_name,
             wt.name as template_name,
             p.status,
             p.address,
             p.notes,
             (
               select ps.name from ${t.project_stages} ps
               where ps.project_id = p.id and ps.status = 'active'
               order by ps.sort_order limit 1
             ) as active_stage,
             p.created_by,
             p.created_at,
             p.updated_at
           from ${t.projects} p
           left join ${t.contacts} ct on ct.id = p.contact_id
           left join ${shared.workflow_templates} wt on wt.id = p.template_id
           order by p.updated_at desc`,
    params: [environment],
  }));
}

/** Campaigns for the active session environment only. */
export async function exportCampaignRows() {
  await ensureSeedData();
  return envSql<CampaignExportRow>((t, environment) => ({
    text: `select
             $1::text as environment,
             c.id,
             c.name,
             c.channels,
             c.budget,
             c.start_date,
             c.outreach_scheduled_on,
             c.end_date,
             c.status,
             c.notes,
             c.emails_sent,
             c.responses_received,
             (
               select count(*)::int
               from ${t.contacts} ct
               where ct.campaign_id = c.id
             ) as lead_count,
             c.created_by,
             c.created_at,
             c.updated_at
           from ${t.campaigns} c
           order by c.updated_at desc`,
    params: [environment],
  }));
}

export async function buildExportCsv(
  dataset: ExportDataset,
): Promise<{ filename: string; csv: string; environment: AppEnvironment }> {
  const environment = await getActiveEnvironment();
  const stamp = new Date().toISOString().slice(0, 10);

  if (dataset === "clients") {
    const rows = await exportClientInteractionRows();
    const csv = toCsv(
      [
        "environment",
        "client_id",
        "client_name",
        "company",
        "email",
        "phone",
        "status",
        "pipeline_stage",
        "campaign_name",
        "client_notes",
        "client_created_at",
        "client_updated_at",
        "interaction_id",
        "interaction_type",
        "occurred_at",
        "interaction_summary",
        "interaction_created_by",
        "interaction_created_at",
      ],
      rows.map((row) => [
        row.environment,
        row.client_id,
        row.client_name,
        row.company,
        row.email,
        row.phone,
        row.status,
        row.pipeline_stage,
        row.campaign_name,
        row.client_notes,
        row.client_created_at,
        row.client_updated_at,
        row.interaction_id,
        row.interaction_type,
        row.occurred_at,
        row.interaction_summary,
        row.interaction_created_by,
        row.interaction_created_at,
      ]),
    );
    return {
      environment,
      filename: `plotline-${environment}-clients-interactions-${stamp}.csv`,
      csv,
    };
  }

  if (dataset === "projects") {
    const rows = await exportProjectRows();
    const csv = toCsv(
      [
        "environment",
        "id",
        "name",
        "contact_name",
        "template_name",
        "status",
        "address",
        "notes",
        "active_stage",
        "created_by",
        "created_at",
        "updated_at",
      ],
      rows.map((row) => [
        row.environment,
        row.id,
        row.name,
        row.contact_name,
        row.template_name,
        row.status,
        row.address,
        row.notes,
        row.active_stage,
        row.created_by,
        row.created_at,
        row.updated_at,
      ]),
    );
    return {
      environment,
      filename: `plotline-${environment}-projects-${stamp}.csv`,
      csv,
    };
  }

  const rows = await exportCampaignRows();
  const csv = toCsv(
    [
      "environment",
      "id",
      "name",
      "channels",
      "budget",
      "start_date",
      "outreach_scheduled_on",
      "end_date",
      "status",
      "notes",
      "emails_sent",
      "responses_received",
      "lead_count",
      "created_by",
      "created_at",
      "updated_at",
    ],
    rows.map((row) => [
      row.environment,
      row.id,
      row.name,
      Array.isArray(row.channels) ? row.channels.join("|") : String(row.channels ?? ""),
      row.budget,
      row.start_date,
      row.outreach_scheduled_on,
      row.end_date,
      row.status,
      row.notes,
      row.emails_sent,
      row.responses_received,
      row.lead_count,
      row.created_by,
      row.created_at,
      row.updated_at,
    ]),
  );
  return {
    environment,
    filename: `plotline-${environment}-campaigns-${stamp}.csv`,
    csv,
  };
}
