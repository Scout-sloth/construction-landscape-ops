import type { AppEnvironment } from "./types";

/**
 * Physical tables for an app environment live in Postgres schemas
 * `live` and `sandbox` (mirrored). Shared reference/auth tables stay
 * in `public` and are not listed on EnvTables.
 */
export type EnvTables = {
  campaigns: string;
  contacts: string;
  projects: string;
  project_stages: string;
  follow_ups: string;
  contact_interactions: string;
  campaign_responses: string;
  campaign_assets: string;
  campaign_outreaches: string;
  campaign_stages: string;
};

const SHARED = {
  users: "public.users",
  workflow_templates: "public.workflow_templates",
  workflow_template_stages: "public.workflow_template_stages",
  campaign_templates: "public.campaign_templates",
  assets: "public.assets",
  integrations: "public.integrations",
} as const;

export type SharedTables = typeof SHARED;

/** Schema-qualified names for env-scoped tables. */
export function tablesFor(environment: AppEnvironment): EnvTables {
  // environment is a closed enum — safe as an identifier.
  return {
    campaigns: `${environment}.campaigns`,
    contacts: `${environment}.contacts`,
    projects: `${environment}.projects`,
    project_stages: `${environment}.project_stages`,
    follow_ups: `${environment}.follow_ups`,
    contact_interactions: `${environment}.contact_interactions`,
    campaign_responses: `${environment}.campaign_responses`,
    campaign_assets: `${environment}.campaign_assets`,
    campaign_outreaches: `${environment}.campaign_outreaches`,
    campaign_stages: `${environment}.campaign_stages`,
  };
}

export function sharedTables(): SharedTables {
  return SHARED;
}
