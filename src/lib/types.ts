export type AppEnvironment = "live" | "sandbox";

export type ContactStatus = "prospect" | "client" | "inactive";
export type PipelineStage =
  | "new"
  | "contacted"
  | "qualified"
  | "estimate"
  | "won"
  | "lost";
export type ProjectStatus = "active" | "on_hold" | "completed";
export type StageStatus = "pending" | "active" | "done";
export type Trade = "construction" | "landscaping";
export type FollowUpStatus = "open" | "done";
export type InteractionType = "call" | "email" | "note" | "meeting";
export type IntegrationKey = "email" | "sms" | "sharepoint";

/**
 * Built-in asset kinds. Stored as free text so custom types can be added
 * without a migration; UI treats unknown values as custom.
 */
export type AssetType = "email" | "sms" | "flyer" | (string & {});

export type Contact = {
  id: string;
  name: string;
  company: string;
  email: string;
  phone: string;
  status: ContactStatus;
  pipeline_stage: PipelineStage;
  notes: string;
  environment: AppEnvironment;
  created_by: string;
  created_at: string;
  updated_at: string;
};

/** Shared reusable content library (email copy, SMS, flyer, etc.). */
export type Asset = {
  id: string;
  name: string;
  asset_type: AssetType;
  subject: string;
  body: string;
  metadata: Record<string, unknown> | string;
  notes: string;
  created_by: string;
  created_at: string;
  updated_at: string;
};

export type WorkflowTemplate = {
  id: string;
  name: string;
  trade: Trade;
  description: string;
  created_at: string;
};

export type WorkflowTemplateStage = {
  id: string;
  template_id: string;
  name: string;
  sort_order: number;
  checklist: string;
};

export type Project = {
  id: string;
  name: string;
  contact_id: string | null;
  contact_name?: string | null;
  contact_email?: string | null;
  template_id: string | null;
  template_name?: string | null;
  status: ProjectStatus;
  address: string;
  notes: string;
  environment: AppEnvironment;
  created_by: string;
  created_at: string;
  updated_at: string;
  active_stage?: string | null;
};

export type ProjectStage = {
  id: string;
  project_id: string;
  name: string;
  sort_order: number;
  status: StageStatus;
  checklist: string;
  completed_at: string | null;
};

export type FollowUp = {
  id: string;
  contact_id: string | null;
  project_id: string | null;
  contact_name?: string | null;
  project_name?: string | null;
  title: string;
  due_at: string | null;
  status: FollowUpStatus;
  environment: AppEnvironment;
  created_by: string;
  created_at: string;
};

export type ContactInteraction = {
  id: string;
  contact_id: string;
  type: InteractionType;
  occurred_at: string;
  summary: string;
  created_by: string;
  created_at: string;
};

export type Integration = {
  id: string;
  key: IntegrationKey;
  name: string;
  status: "coming_later" | "stub";
  description: string;
  updated_at: string;
};

export const PIPELINE_STAGES: { id: PipelineStage; label: string }[] = [
  { id: "new", label: "New" },
  { id: "contacted", label: "Contacted" },
  { id: "qualified", label: "Qualified" },
  { id: "estimate", label: "Estimate" },
  { id: "won", label: "Won" },
  { id: "lost", label: "Lost" },
];

export const INTERACTION_TYPES: { id: InteractionType; label: string }[] = [
  { id: "call", label: "Call" },
  { id: "email", label: "Email" },
  { id: "note", label: "Note" },
  { id: "meeting", label: "Meeting" },
];

/** Built-in asset types shown in the Assets UI. Custom types stay allowed. */
export const ASSET_TYPE_OPTIONS: { id: string; label: string; hint: string }[] = [
  { id: "email", label: "Email", hint: "Subject + body for outbound email" },
  { id: "sms", label: "SMS", hint: "Short text message body" },
  { id: "flyer", label: "Flyer", hint: "Print / handout copy and notes" },
];

export const ASSET_TYPE_LABELS: Record<string, string> = Object.fromEntries(
  ASSET_TYPE_OPTIONS.map((option) => [option.id, option.label]),
);

export function formatAssetType(assetType: string | null | undefined): string {
  const key = (assetType ?? "").trim();
  if (!key) return "Asset";
  return ASSET_TYPE_LABELS[key] ?? key;
}

export function parseAssetMetadata(
  value: Record<string, unknown> | string | null | undefined,
): Record<string, unknown> {
  if (value == null) return {};
  if (typeof value === "object" && !Array.isArray(value)) return value;
  if (typeof value === "string" && value.trim()) {
    try {
      const parsed = JSON.parse(value) as unknown;
      if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
        return parsed as Record<string, unknown>;
      }
    } catch {
      return {};
    }
  }
  return {};
}
