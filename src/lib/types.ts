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
/** Synced from the active campaign stage (not a free-form dropdown). */
export type CampaignStatus = "planning" | "active" | "monitoring";
export type CampaignStageKey =
  | "define"
  | "audience"
  | "in_flight"
  | "closeout";
/** Delivery channel for a planned campaign communication. Email now; others later. */
export type CampaignChannel = "email" | "sms" | "social" | "print" | (string & {});
/** Scheduled plan rows vs In-flight ad hoc send. */
export type CampaignCommunicationIntent = "scheduled" | "ad_hoc";
/** Delivery attempt state for a communication (ad hoc send uses these). */
export type CampaignCommunicationSendStatus =
  | "planned"
  | "sent"
  | "blocked_placeholder"
  | "failed"
  | "partial";
export type RecipientGroupSourceKind = "placeholder" | "audience";

export type AudienceSourceKind = "manual_crm" | "excel" | "integration";
export type AudienceIntegrationStatus = "stub" | "not_connected";

export type Audience = {
  id: string;
  name: string;
  description: string;
  source_kind: AudienceSourceKind;
  integration_key: IntegrationKey | null;
  integration_status: AudienceIntegrationStatus | null;
  source_meta: Record<string, unknown> | string;
  created_by: string;
  created_at: string;
  updated_at: string;
  member_count?: number;
};

export type AudienceMember = {
  id: string;
  audience_id: string;
  contact_id: string | null;
  email: string;
  display_name: string;
  created_at: string;
  contact_name?: string | null;
};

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

/** Timed advertising campaign (env-scoped). */
export type Campaign = {
  id: string;
  name: string;
  status: CampaignStatus;
  start_date: string | null;
  end_date: string | null;
  notes: string;
  environment: AppEnvironment;
  created_by: string;
  created_at: string;
  updated_at: string;
  communication_count?: number;
  recipient_group_count?: number;
  active_stage?: string | null;
  active_stage_key?: CampaignStageKey | null;
};

/** Fixed four-stage campaign rail (mirrors project_stages shape + stage_key). */
export type CampaignStage = {
  id: string;
  campaign_id: string;
  stage_key: CampaignStageKey;
  name: string;
  sort_order: number;
  status: StageStatus;
  checklist: string;
  completed_at: string | null;
};

export const CAMPAIGN_STAGE_DEFS: {
  key: CampaignStageKey;
  name: string;
  sort_order: number;
  checklist: string;
}[] = [
  {
    key: "define",
    name: "Define",
    sort_order: 1,
    checklist: "Name, proposed start date, proposed end date",
  },
  {
    key: "audience",
    name: "Audience & communications",
    sort_order: 2,
    checklist: "Select recipient groups; define communications from assets",
  },
  {
    key: "in_flight",
    name: "In flight",
    sort_order: 3,
    checklist:
      "Scheduled + ad hoc communications; send while window is open",
  },
  {
    key: "closeout",
    name: "Closeout & monitoring",
    sort_order: 4,
    checklist: "Scheduled activities ended — monitor responses (stays open)",
  },
];

/** Planned or ad hoc communication attached from an asset (channel extensible). */
export type CampaignCommunication = {
  id: string;
  campaign_id: string;
  asset_id: string | null;
  asset_name?: string | null;
  channel: CampaignChannel;
  name: string;
  subject: string;
  body: string;
  scheduled_on: string | null;
  intent: CampaignCommunicationIntent;
  send_status: CampaignCommunicationSendStatus;
  sent_at: string | null;
  send_result: string;
  sort_order: number;
  created_at: string;
  updated_at: string;
};

/** How a campaign communication reply was captured. */
export type CampaignCommunicationReplySource = "manual" | "webhook";

/** Inbound or manually logged reply nested under a campaign communication. */
export type CampaignCommunicationReply = {
  id: string;
  communication_id: string;
  campaign_id: string;
  contact_id: string | null;
  contact_name?: string | null;
  from_email: string;
  from_name: string;
  subject: string;
  body: string;
  source: CampaignCommunicationReplySource;
  provider_message_id: string | null;
  occurred_at: string;
  created_by: string;
  created_at: string;
  campaign_name?: string | null;
};

export type ClientEmailSendSource = "client" | "project" | "integrations";

/** Outbound CRM / project / Integrations email that can receive a plus-addressed reply. */
export type ClientEmailSend = {
  id: string;
  contact_id: string;
  project_id: string | null;
  source: ClientEmailSendSource;
  subject: string;
  body: string;
  provider_message_id: string | null;
  created_by: string;
  sent_at: string;
  created_at: string;
};

/** Inbound reply attached to a client-mail send and shown on that client. */
export type ClientEmailReply = {
  id: string;
  send_id: string;
  contact_id: string;
  replier_contact_id: string | null;
  replier_contact_name?: string | null;
  from_email: string;
  from_name: string;
  subject: string;
  body: string;
  source: "webhook";
  provider_message_id: string | null;
  occurred_at: string;
  created_by: string;
  created_at: string;
  send_source?: ClientEmailSendSource | null;
  send_subject?: string | null;
};

/**
 * Target recipient group. source_kind is always `placeholder` until real
 * audience sourcing lands — do not treat these as live CRM segments.
 */
export type CampaignRecipientGroup = {
  id: string;
  campaign_id: string;
  name: string;
  description: string;
  source_kind: RecipientGroupSourceKind;
  audience_id: string | null;
  audience_name?: string | null;
  audience_source_kind?: AudienceSourceKind | null;
  audience_integration_status?: AudienceIntegrationStatus | null;
  sort_order: number;
  created_at: string;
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

export function parseAudienceMeta(
  value: Record<string, unknown> | string | null | undefined,
): Record<string, unknown> {
  return parseAssetMetadata(value);
}

export function formatAudienceSourceKind(
  sourceKind: string | null | undefined,
): string {
  switch (sourceKind) {
    case "manual_crm":
      return "CRM selection";
    case "excel":
      return "Excel upload";
    case "integration":
      return "External integration";
    default:
      return sourceKind ?? "—";
  }
}

export function formatAudienceIntegrationStatus(
  status: string | null | undefined,
): string {
  switch (status) {
    case "stub":
      return "Stub — not connected";
    case "not_connected":
      return "Not connected";
    default:
      return "";
  }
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

export const CAMPAIGN_STATUSES: { id: CampaignStatus; label: string }[] = [
  { id: "planning", label: "Planning" },
  { id: "active", label: "Active" },
  { id: "monitoring", label: "Monitoring" },
];

/** Channels available in the UI today. Schema accepts other text values later. */
export const CAMPAIGN_CHANNEL_OPTIONS: {
  id: string;
  label: string;
  available: boolean;
}[] = [
  { id: "email", label: "Email", available: true },
  { id: "sms", label: "SMS", available: false },
  { id: "social", label: "Social", available: false },
  { id: "print", label: "Print delivery", available: false },
];

export const CAMPAIGN_CHANNEL_LABELS: Record<string, string> = Object.fromEntries(
  CAMPAIGN_CHANNEL_OPTIONS.map((option) => [option.id, option.label]),
);

export function formatCampaignChannel(channel: string | null | undefined): string {
  const key = (channel ?? "").trim();
  if (!key) return "Channel";
  return CAMPAIGN_CHANNEL_LABELS[key] ?? key;
}

export function formatCampaignStatus(status: string | null | undefined): string {
  const key = (status ?? "").trim() as CampaignStatus;
  return CAMPAIGN_STATUSES.find((item) => item.id === key)?.label ?? status ?? "—";
}

export function formatCampaignCommunicationIntent(
  intent: string | null | undefined,
): string {
  if (intent === "ad_hoc") return "Ad hoc";
  return "Scheduled";
}

export function formatCampaignSendStatus(
  status: string | null | undefined,
): string {
  switch (status) {
    case "sent":
      return "Sent";
    case "blocked_placeholder":
      return "Blocked (placeholder audience)";
    case "failed":
      return "Send failed";
    case "partial":
      return "Partially sent";
    case "planned":
    default:
      return "Planned";
  }
}
