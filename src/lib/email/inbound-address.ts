import {
  isAppEnvironment,
  type AppEnvironment,
} from "@/lib/environment";

/**
 * Plus-address Reply-To used to route Resend inbound replies:
 *   plotline+{env}+{routeId}@{RESEND_INBOUND_DOMAIN}
 * routeId is a campaign_communications id, or a contact_email_sends id
 * for CRM / project / Integrations mail. Same local-part format either way.
 */
const LOCAL_PREFIX = "plotline";

export function getInboundReplyDomain(): string {
  return (process.env.RESEND_INBOUND_DOMAIN ?? "").trim().toLowerCase();
}

export function buildCampaignReplyTo(
  communicationId: string,
  environment: AppEnvironment,
): string | undefined {
  const domain = getInboundReplyDomain();
  const id = communicationId.trim();
  if (!domain || !id) return undefined;
  return `${LOCAL_PREFIX}+${environment}+${id}@${domain}`;
}

export type ParsedInboundAddress = {
  environment: AppEnvironment;
  /** Campaign communication id or client-mail send id from the plus-address. */
  communicationId: string;
};

/**
 * Extract plotline+{env}+{uuid} from a To/Cc address (or list).
 */
export function parseInboundReplyAddress(
  raw: string | string[] | null | undefined,
): ParsedInboundAddress | null {
  const values = Array.isArray(raw) ? raw : raw ? [raw] : [];
  for (const value of values) {
    const email = extractEmail(value);
    if (!email) continue;
    const at = email.lastIndexOf("@");
    if (at <= 0) continue;
    const local = email.slice(0, at);
    const match = local.match(
      /^plotline\+(live|sandbox)\+([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/i,
    );
    if (!match) continue;
    const environment = match[1].toLowerCase();
    if (!isAppEnvironment(environment)) continue;
    return {
      environment,
      communicationId: match[2].toLowerCase(),
    };
  }
  return null;
}

function extractEmail(raw: string): string {
  const value = raw.trim();
  const angled = value.match(/<([^>]+)>/);
  return (angled ? angled[1] : value).trim().toLowerCase();
}
