import type { AppEnvironment } from "./types";

/**
 * Physical tables for an app environment live in Postgres schemas
 * `live` and `sandbox` (mirrored). Shared reference/auth tables stay
 * in `public` and are not listed on EnvTables.
 */
export type EnvTables = {
  contacts: string;
  projects: string;
  project_stages: string;
  follow_ups: string;
  contact_interactions: string;
  contact_email_sends: string;
  contact_email_replies: string;
  campaigns: string;
  campaign_stages: string;
  campaign_communications: string;
  campaign_communication_replies: string;
  campaign_recipient_groups: string;
  audiences: string;
  audience_members: string;
};

const SHARED = {
  users: "public.users",
  workflow_templates: "public.workflow_templates",
  workflow_template_stages: "public.workflow_template_stages",
  assets: "public.assets",
  integrations: "public.integrations",
} as const;

export type SharedTables = typeof SHARED;

/** Schema-qualified names for env-scoped tables. */
export function tablesFor(environment: AppEnvironment): EnvTables {
  // environment is a closed enum — safe as an identifier.
  return {
    contacts: `${environment}.contacts`,
    projects: `${environment}.projects`,
    project_stages: `${environment}.project_stages`,
    follow_ups: `${environment}.follow_ups`,
    contact_interactions: `${environment}.contact_interactions`,
    contact_email_sends: `${environment}.contact_email_sends`,
    contact_email_replies: `${environment}.contact_email_replies`,
    campaigns: `${environment}.campaigns`,
    campaign_stages: `${environment}.campaign_stages`,
    campaign_communications: `${environment}.campaign_communications`,
    campaign_communication_replies: `${environment}.campaign_communication_replies`,
    campaign_recipient_groups: `${environment}.campaign_recipient_groups`,
    audiences: `${environment}.audiences`,
    audience_members: `${environment}.audience_members`,
  };
}

export function sharedTables(): SharedTables {
  return SHARED;
}
