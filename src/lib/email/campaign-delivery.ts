import { newId } from "@/lib/db";
import type { AppEnvironment } from "@/lib/environment";
import { sendEmail } from "@/lib/email";
import { buildCampaignReplyTo } from "@/lib/email/inbound-address";
import { envSql } from "@/lib/repo";

export type CampaignEmailRecipient = {
  id: string;
  name: string;
  email: string;
};

function escapeHtml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

function textToHtml(text: string): string {
  return `<p>${escapeHtml(text).replaceAll("\n", "<br />")}</p>`;
}

const EMAIL_SNIPPET_MAX = 140;

function bodySnippet(body: string, max = EMAIL_SNIPPET_MAX): string {
  const compact = body.replace(/\s+/g, " ").trim();
  if (!compact) return "";
  if (compact.length <= max) return compact;
  return `${compact.slice(0, Math.max(1, max - 1)).trimEnd()}…`;
}

function escapeLikePattern(value: string): string {
  return value.replaceAll("\\", "\\\\").replaceAll("%", "\\%").replaceAll("_", "\\_");
}

function emailInteractionSummary(
  subject: string,
  body: string,
  messageId: string,
): string {
  const snippet = bodySnippet(body);
  const head = subject.trim() || "(no subject)";
  return snippet
    ? `Email: ${head} — ${snippet} (id ${messageId})`
    : `Email: ${head} (id ${messageId})`;
}

/**
 * Insert an email interaction for a successful send. Skips when an
 * interaction for the same provider message id already exists (idempotent).
 */
async function logEmailInteraction(
  input: {
    contactId: string;
    subject: string;
    body: string;
    messageId: string;
    createdBy: string;
  },
  environment?: AppEnvironment,
) {
  const summary = emailInteractionSummary(
    input.subject,
    input.body,
    input.messageId,
  );
  const idMarker = `(id ${input.messageId})`;

  await envSql(
    (t) => ({
      text: `insert into ${t.contact_interactions}
      (id, contact_id, type, occurred_at, summary, created_by)
     select $1, $2, 'email', $3, $4, $5
     where not exists (
       select 1
       from ${t.contact_interactions}
       where contact_id = $2
         and type = 'email'
         and summary like $6 escape '\\'
     )`,
      params: [
        newId(),
        input.contactId,
        new Date().toISOString(),
        summary,
        input.createdBy,
        `%${escapeLikePattern(idMarker)}`,
      ],
    }),
    environment,
  );
}

async function deliverToContact(
  input: {
    contact: CampaignEmailRecipient;
    subject: string;
    body: string;
    createdBy: string;
    replyTo?: string;
  },
  environment?: AppEnvironment,
): Promise<{ ok: true; messageId: string } | { ok: false; error: string }> {
  const to = input.contact.email.trim();
  if (!to) {
    return { ok: false, error: "missing_to" };
  }

  try {
    const result = await sendEmail({
      to,
      subject: input.subject,
      text: input.body,
      html: textToHtml(input.body),
      ...(input.replyTo ? { replyTo: input.replyTo } : {}),
    });
    await logEmailInteraction(
      {
        contactId: input.contact.id,
        subject: input.subject,
        body: input.body,
        messageId: result.id,
        createdBy: input.createdBy,
      },
      environment,
    );
    return { ok: true, messageId: result.id };
  } catch (err) {
    const sendError = err instanceof Error ? err.message : "send_failed";
    // Never log API keys; provider messages only.
    console.error("[email] send failed:", sendError);
    return { ok: false, error: "send_failed" };
  }
}

/**
 * Blast the same subject/body to resolved campaign contacts via Resend.
 * Skips blank emails; returns per-recipient outcomes for partial sends.
 * When a route id + environment are set and RESEND_INBOUND_DOMAIN is
 * configured, Reply-To plus-addresses route inbound replies to that row.
 * Campaign sends pass communicationId; client/project/Integrations sends
 * pass replyRouteId (contact_email_sends id). Same plus-address format.
 */
export async function deliverCampaignEmails(input: {
  recipients: CampaignEmailRecipient[];
  subject: string;
  body: string;
  createdBy: string;
  environment?: AppEnvironment;
  communicationId?: string;
  replyRouteId?: string;
}): Promise<{
  sent: number;
  failed: number;
  skipped: number;
  messageIds: string[];
}> {
  let sent = 0;
  let failed = 0;
  let skipped = 0;
  const messageIds: string[] = [];
  const routeId = (input.communicationId || input.replyRouteId || "").trim();
  const replyTo =
    routeId && input.environment
      ? buildCampaignReplyTo(routeId, input.environment)
      : undefined;

  for (const contact of input.recipients) {
    if (!contact.email.trim()) {
      skipped += 1;
      continue;
    }
    const result = await deliverToContact(
      {
        contact,
        subject: input.subject,
        body: input.body,
        createdBy: input.createdBy,
        replyTo,
      },
      input.environment,
    );
    if (result.ok) {
      sent += 1;
      messageIds.push(result.messageId);
    } else {
      failed += 1;
    }
  }

  return { sent, failed, skipped, messageIds };
}
