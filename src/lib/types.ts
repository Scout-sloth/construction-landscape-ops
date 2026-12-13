export type AppEnvironment = "live" | "sandbox";

export type ContactStatus = "prospect" | "client" | "inactive";
export type PipelineStage =
  | "new"
  | "contacted"
  | "qualified"
  | "estimate"
  | "won"
  | "lost";
/** Outreach channels. Email is the working MVP channel; SMS reserved for later. */
export type CampaignChannel = "email" | "sms";
export type CampaignStatus = "draft" | "active" | "paused" | "completed";
export type ProjectStatus = "active" | "on_hold" | "completed";
export type StageStatus = "pending" | "active" | "done";
export type Trade = "construction" | "landscaping";
export type FollowUpStatus = "open" | "done";
export type InteractionType = "call" | "email" | "note" | "meeting";
export type IntegrationKey = "email" | "sms" | "sharepoint";

export type Contact = {
  id: string;
  name: string;
  company: string;
  email: string;
  phone: string;
  status: ContactStatus;
  pipeline_stage: PipelineStage;
  campaign_id: string | null;
  campaign_name?: string | null;
  notes: string;
  environment: AppEnvironment;
  created_by: string;
  created_at: string;
  updated_at: string;
};

export type Campaign = {
  id: string;
  name: string;
  channels: CampaignChannel[] | string;
  budget: string | number;
  start_date: string | null;
  outreach_scheduled_on: string | null;
  end_date: string | null;
  status: CampaignStatus;
  notes: string;
  message_subject: string;
  message_body: string;
  emails_sent: number;
  responses_received: number;
  environment: AppEnvironment;
  created_by: string;
  created_at: string;
  updated_at: string;
  lead_count?: number;
};

export type CampaignTemplate = {
  id: string;
  name: string;
  channels: CampaignChannel[] | string;
  budget: string | number;
  notes: string;
  message_subject: string;
  message_body: string;
  created_by: string;
  created_at: string;
  updated_at: string;
};

export type CampaignResponse = {
  id: string;
  campaign_id: string;
  contact_id: string | null;
  contact_name?: string | null;
  note: string;
  recorded_by: string;
  recorded_at: string;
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

export const CHANNEL_LABELS: Record<CampaignChannel, string> = {
  email: "Email",
  sms: "SMS",
};

/** Channels shown in UI today. SMS is listed but not selectable yet. */
export const CHANNEL_OPTIONS: {
  id: CampaignChannel;
  label: string;
  available: boolean;
}[] = [
  { id: "email", label: "Email", available: true },
  { id: "sms", label: "SMS (coming later)", available: false },
];

export function normalizeChannels(
  value: CampaignChannel[] | string | null | undefined,
): CampaignChannel[] {
  if (Array.isArray(value)) {
    return value.filter((item): item is CampaignChannel =>
      item === "email" || item === "sms",
    );
  }
  if (typeof value === "string" && value.trim()) {
    const trimmed = value.trim();
    if (trimmed.startsWith("{") && trimmed.endsWith("}")) {
      return trimmed
        .slice(1, -1)
        .split(",")
        .map((part) => part.trim().replace(/^"|"$/g, ""))
        .filter((item): item is CampaignChannel =>
          item === "email" || item === "sms",
        );
    }
    return trimmed
      .split(",")
      .map((part) => part.trim())
      .filter((item): item is CampaignChannel =>
        item === "email" || item === "sms",
      );
  }
  return ["email"];
}

export function formatChannels(
  value: CampaignChannel[] | string | null | undefined,
): string {
  const channels = normalizeChannels(value);
  if (channels.length === 0) return CHANNEL_LABELS.email;
  return channels.map((channel) => CHANNEL_LABELS[channel]).join(", ");
}

export const INTERACTION_TYPES: { id: InteractionType; label: string }[] = [
  { id: "call", label: "Call" },
  { id: "email", label: "Email" },
  { id: "note", label: "Note" },
  { id: "meeting", label: "Meeting" },
];
