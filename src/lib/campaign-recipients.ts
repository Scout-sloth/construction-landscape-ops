import type { AppEnvironment } from "./environment";
import { envSql } from "./repo";
import type { CampaignRecipientGroup } from "./types";

export type ResolvedCampaignRecipient = {
  id: string;
  name: string;
  email: string;
};

export type CampaignRecipientResolution = {
  recipients: ResolvedCampaignRecipient[];
  /** True when every group is still placeholder-sourced (no CRM membership). */
  allPlaceholder: boolean;
  groupCount: number;
  reason:
    | "ok"
    | "no_groups"
    | "placeholder"
    | "empty_membership";
};

/**
 * Resolve deliverable emails for a campaign's recipient groups.
 * Placeholder groups have no membership table yet — they never yield emails.
 * When real sourcing lands, extend here (join membership → contacts.email).
 */
export async function resolveCampaignRecipients(
  campaignId: string,
  environment?: AppEnvironment,
): Promise<CampaignRecipientResolution> {
  const groups = await envSql<CampaignRecipientGroup>(
    (t) => ({
      text: `select *
     from ${t.campaign_recipient_groups}
     where campaign_id = $1
     order by sort_order asc, created_at asc`,
      params: [campaignId],
    }),
    environment,
  );

  if (groups.length === 0) {
    return {
      recipients: [],
      allPlaceholder: true,
      groupCount: 0,
      reason: "no_groups",
    };
  }

  const allPlaceholder = groups.every(
    (group) => group.source_kind === "placeholder",
  );
  if (allPlaceholder) {
    return {
      recipients: [],
      allPlaceholder: true,
      groupCount: groups.length,
      reason: "placeholder",
    };
  }

  // Future: resolve non-placeholder source_kind rows to contact emails.
  return {
    recipients: [],
    allPlaceholder: false,
    groupCount: groups.length,
    reason: "empty_membership",
  };
}
