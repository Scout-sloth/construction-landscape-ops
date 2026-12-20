import type { AppEnvironment } from "./environment";
import { envSql } from "./repo";
import type {
  Audience,
  CampaignRecipientGroup,
} from "./types";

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
    | "empty_membership"
    | "integration_stub";
};

/**
 * Resolve deliverable emails for a campaign's recipient groups.
 * Placeholder groups have no membership. Audience-linked groups load
 * saved audience members with deliverable emails.
 */
export async function resolveCampaignRecipients(
  campaignId: string,
  environment?: AppEnvironment,
): Promise<CampaignRecipientResolution> {
  const groups = await envSql<CampaignRecipientGroup>(
    (t) => ({
      text: `select rg.*,
              a.name as audience_name,
              a.source_kind as audience_source_kind,
              a.integration_status as audience_integration_status
       from ${t.campaign_recipient_groups} rg
       left join ${t.audiences} a on a.id = rg.audience_id
       where rg.campaign_id = $1
       order by rg.sort_order asc, rg.created_at asc`,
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

  const audienceGroups = groups.filter(
    (group) => group.source_kind === "audience" && group.audience_id,
  );
  if (audienceGroups.length === 0) {
    return {
      recipients: [],
      allPlaceholder: false,
      groupCount: groups.length,
      reason: "empty_membership",
    };
  }

  const hasIntegrationStub = audienceGroups.some(
    (group) =>
      group.audience_source_kind === "integration" ||
      group.audience_integration_status === "stub" ||
      group.audience_integration_status === "not_connected",
  );

  const audienceIds = [
    ...new Set(
      audienceGroups
        .map((group) => group.audience_id)
        .filter((id): id is string => Boolean(id)),
    ),
  ];

  const audiences = await envSql<Audience>(
    (t) => ({
      text: `select * from ${t.audiences} where id = any($1::text[])`,
      params: [audienceIds],
    }),
    environment,
  );
  const integrationOnly =
    audiences.length > 0 &&
    audiences.every(
      (audience) =>
        audience.source_kind === "integration" &&
        (audience.integration_status === "stub" ||
          audience.integration_status === "not_connected"),
    );

  if (integrationOnly) {
    return {
      recipients: [],
      allPlaceholder: false,
      groupCount: groups.length,
      reason: "integration_stub",
    };
  }

  const memberRows = await envSql<{
    contact_id: string | null;
    email: string;
    display_name: string;
    contact_name: string | null;
  }>(
    (t) => ({
      text: `select m.contact_id, m.email, m.display_name, c.name as contact_name
       from ${t.audience_members} m
       left join ${t.contacts} c on c.id = m.contact_id
       where m.audience_id = any($1::text[])`,
      params: [audienceIds],
    }),
    environment,
  );

  const byEmail = new Map<string, ResolvedCampaignRecipient>();
  for (const row of memberRows) {
    const email = row.email.trim().toLowerCase();
    if (!email || !/@/.test(email)) continue;
    if (byEmail.has(email)) continue;
    byEmail.set(email, {
      id: row.contact_id ?? email,
      name: row.contact_name || row.display_name || email,
      email,
    });
  }

  const recipients = [...byEmail.values()].sort((a, b) =>
    a.name.localeCompare(b.name),
  );

  if (recipients.length === 0) {
    return {
      recipients: [],
      allPlaceholder: false,
      groupCount: groups.length,
      reason: hasIntegrationStub ? "integration_stub" : "empty_membership",
    };
  }

  return {
    recipients,
    allPlaceholder: false,
    groupCount: groups.length,
    reason: "ok",
  };
}