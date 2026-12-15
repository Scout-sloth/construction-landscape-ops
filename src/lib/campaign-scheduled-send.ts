import { todayPacificYmd } from "@/lib/campaign-lifecycle";
import {
  resolveCampaignRecipients,
  type CampaignRecipientResolution,
} from "@/lib/campaign-recipients";
import { isEmailConfigured } from "@/lib/email";
import { deliverCampaignEmails } from "@/lib/email/campaign-delivery";
import { getActiveEnvironment, type AppEnvironment } from "@/lib/environment";
import { sql } from "@/lib/repo";
import { tablesFor } from "@/lib/tables";
import type { CampaignCommunicationSendStatus } from "@/lib/types";

export type ScheduledSendOutcome =
  | "sent"
  | "partial"
  | "blocked_placeholder"
  | "failed";

export type ScheduledSendRunSummary = {
  today: string;
  environment: AppEnvironment;
  due: number;
  sent: number;
  partial: number;
  blocked: number;
  failed: number;
  outcomes: Array<{
    communicationId: string;
    campaignId: string;
    outcome: ScheduledSendOutcome;
    detail: string;
  }>;
};

type DueCommunication = {
  id: string;
  campaign_id: string;
  name: string;
  subject: string;
  body: string;
  created_by: string;
};

function placeholderMessage(
  resolution: CampaignRecipientResolution,
): string {
  if (resolution.reason === "no_groups") {
    return "Scheduled send due, but this campaign has no recipient groups. Delivery blocked — add audience groups with real CRM emails.";
  }
  if (resolution.reason === "placeholder") {
    return `Scheduled send due, but recipient groups (${resolution.groupCount}) are still placeholders with no CRM emails. Delivery blocked until real audience sourcing is wired.`;
  }
  return "Scheduled send due, but recipient groups did not resolve any emails. Delivery blocked.";
}

async function markSend(
  environment: AppEnvironment,
  campaignId: string,
  communicationId: string,
  status: CampaignCommunicationSendStatus,
  result: string,
  sentAt: string | null,
) {
  const t = tablesFor(environment);
  await sql(
    `update ${t.campaign_communications} set
      send_status = $3,
      send_result = $4,
      sent_at = $5,
      updated_at = now()
     where id = $1 and campaign_id = $2`,
    [communicationId, campaignId, status, result, sentAt],
  );
  await sql(
    `update ${t.campaigns} set updated_at = now() where id = $1`,
    [campaignId],
  );
}

/**
 * Send (or clearly block) due scheduled email communications for the
 * active environment. Due = Pacific calendar date reached, campaign In
 * flight, intent scheduled, still planned. Runs on campaign list/detail
 * load and via /api/jobs/due-scheduled-emails — no external scheduler
 * required for local MVP.
 */
export async function processDueScheduledCampaignEmails(
  today = todayPacificYmd(),
  environment?: AppEnvironment,
): Promise<ScheduledSendRunSummary> {
  const env = environment ?? (await getActiveEnvironment());
  const t = tablesFor(env);

  const due = await sql<DueCommunication>(
    `select cc.id,
            cc.campaign_id,
            cc.name,
            cc.subject,
            cc.body,
            coalesce(nullif(trim(c.created_by), ''), 'system:scheduled') as created_by
     from ${t.campaign_communications} cc
     join ${t.campaigns} c on c.id = cc.campaign_id
     join ${t.campaign_stages} s
       on s.campaign_id = c.id and s.stage_key = 'in_flight'
     where s.status = 'active'
       and coalesce(nullif(trim(cc.intent), ''), 'scheduled') = 'scheduled'
       and lower(trim(cc.channel)) = 'email'
       and cc.scheduled_on is not null
       and cc.scheduled_on <= $1::date
       and coalesce(nullif(trim(cc.send_status), ''), 'planned') = 'planned'
     order by cc.scheduled_on asc, cc.sort_order asc, cc.created_at asc`,
    [today],
  );

  const summary: ScheduledSendRunSummary = {
    today,
    environment: env,
    due: due.length,
    sent: 0,
    partial: 0,
    blocked: 0,
    failed: 0,
    outcomes: [],
  };

  for (const item of due) {
    const subject = (item.subject ?? "").trim();
    const body = (item.body ?? "").trim();
    if (!subject || !body) {
      const detail =
        "Scheduled send due, but subject or body is empty. Delivery failed — attach an email asset with copy or edit the communication.";
      await markSend(env, item.campaign_id, item.id, "failed", detail, null);
      summary.failed += 1;
      summary.outcomes.push({
        communicationId: item.id,
        campaignId: item.campaign_id,
        outcome: "failed",
        detail,
      });
      continue;
    }

    const resolution = await resolveCampaignRecipients(item.campaign_id, env);
    if (resolution.recipients.length === 0) {
      const detail = placeholderMessage(resolution);
      await markSend(
        env,
        item.campaign_id,
        item.id,
        "blocked_placeholder",
        detail,
        null,
      );
      summary.blocked += 1;
      summary.outcomes.push({
        communicationId: item.id,
        campaignId: item.campaign_id,
        outcome: "blocked_placeholder",
        detail,
      });
      continue;
    }

    if (!isEmailConfigured()) {
      const detail =
        "Scheduled send due, but email is not configured (RESEND_API_KEY / RESEND_FROM). Delivery failed.";
      await markSend(env, item.campaign_id, item.id, "failed", detail, null);
      summary.failed += 1;
      summary.outcomes.push({
        communicationId: item.id,
        campaignId: item.campaign_id,
        outcome: "failed",
        detail,
      });
      continue;
    }

    const blast = await deliverCampaignEmails({
      recipients: resolution.recipients,
      subject,
      body,
      createdBy: item.created_by || "system:scheduled",
      environment: env,
      communicationId: item.id,
    });

    if (blast.sent > 0 && blast.failed === 0) {
      const detail = `Scheduled send delivered to ${blast.sent} recipient${blast.sent === 1 ? "" : "s"} via Resend on ${today} (Pacific).`;
      await markSend(
        env,
        item.campaign_id,
        item.id,
        "sent",
        detail,
        new Date().toISOString(),
      );
      summary.sent += 1;
      summary.outcomes.push({
        communicationId: item.id,
        campaignId: item.campaign_id,
        outcome: "sent",
        detail,
      });
      continue;
    }

    if (blast.sent > 0) {
      const detail = `Scheduled send partial on ${today} (Pacific): sent ${blast.sent}, failed ${blast.failed}, skipped ${blast.skipped}.`;
      await markSend(
        env,
        item.campaign_id,
        item.id,
        "partial",
        detail,
        new Date().toISOString(),
      );
      summary.partial += 1;
      summary.outcomes.push({
        communicationId: item.id,
        campaignId: item.campaign_id,
        outcome: "partial",
        detail,
      });
      continue;
    }

    const detail = `Scheduled send failed for all ${blast.failed} recipient${blast.failed === 1 ? "" : "s"} on ${today} (Pacific).`;
    await markSend(env, item.campaign_id, item.id, "failed", detail, null);
    summary.failed += 1;
    summary.outcomes.push({
      communicationId: item.id,
      campaignId: item.campaign_id,
      outcome: "failed",
      detail,
    });
  }

  return summary;
}
