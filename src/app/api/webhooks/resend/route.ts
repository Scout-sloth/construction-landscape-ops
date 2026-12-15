import { NextResponse } from "next/server";
import {
  parseFromHeader,
  recordCampaignCommunicationReply,
} from "@/lib/email/inbound-reply";
import {
  isAppEnvironment,
  type AppEnvironment,
} from "@/lib/environment";

/**
 * Resend inbound / webhook stub for campaign email replies.
 *
 * Full Resend inbound wiring needs a receiving domain + webhook signing secret.
 * Today only RESEND_API_KEY / RESEND_FROM are configured for outbound, so this
 * route accepts a documented JSON body for local/MVP ingest. When
 * RESEND_WEBHOOK_SECRET is set, require `Authorization: Bearer <secret>`
 * (or `x-resend-webhook-secret`) — never invent secrets.
 *
 * Example:
 *   POST /api/webhooks/resend?env=sandbox
 *   {
 *     "type": "email.received",
 *     "data": {
 *       "communication_id": "<campaign_communications.id>",
 *       "from": "Ada Lovelace <ada@example.com>",
 *       "subject": "Re: Spring promo",
 *       "text": "Interested — call me.",
 *       "email_id": "optional-provider-id"
 *     }
 *   }
 */
function resolveEnvironment(request: Request): AppEnvironment {
  const url = new URL(request.url);
  const fromQuery = url.searchParams.get("env")?.trim() ?? "";
  if (isAppEnvironment(fromQuery)) return fromQuery;
  const fromHeader = request.headers.get("x-plotline-env")?.trim() ?? "";
  if (isAppEnvironment(fromHeader)) return fromHeader;
  return "live";
}

function authorizeWebhook(request: Request): boolean {
  const secret = process.env.RESEND_WEBHOOK_SECRET?.trim() ?? "";
  if (!secret) return true;
  const bearer = request.headers.get("authorization")?.trim() ?? "";
  if (bearer.toLowerCase().startsWith("bearer ")) {
    return bearer.slice(7).trim() === secret;
  }
  const header = request.headers.get("x-resend-webhook-secret")?.trim() ?? "";
  return header === secret;
}

type InboundPayload = {
  type?: string;
  data?: {
    communication_id?: string;
    campaign_id?: string;
    from?: string;
    from_email?: string;
    from_name?: string;
    subject?: string;
    text?: string;
    body?: string;
    html?: string;
    email_id?: string;
    message_id?: string;
    created_at?: string;
  };
  // Flat MVP shape also accepted
  communication_id?: string;
  campaign_id?: string;
  from?: string;
  from_email?: string;
  from_name?: string;
  subject?: string;
  text?: string;
  body?: string;
  email_id?: string;
  message_id?: string;
  created_at?: string;
};

export async function POST(request: Request) {
  if (!authorizeWebhook(request)) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }

  let payload: InboundPayload;
  try {
    payload = (await request.json()) as InboundPayload;
  } catch {
    return NextResponse.json({ error: "invalid_json" }, { status: 400 });
  }

  const data = payload.data ?? {};
  const communicationId = (
    data.communication_id ||
    payload.communication_id ||
    ""
  ).trim();
  if (!communicationId) {
    return NextResponse.json(
      { error: "missing_communication_id" },
      { status: 400 },
    );
  }

  const fromRaw =
    data.from ||
    payload.from ||
    data.from_email ||
    payload.from_email ||
    "";
  const parsed = parseFromHeader(fromRaw);
  const fromEmail = (parsed.email || data.from_email || payload.from_email || "").trim();
  const fromName = (
    parsed.name ||
    data.from_name ||
    payload.from_name ||
    ""
  ).trim();

  if (!fromEmail) {
    return NextResponse.json({ error: "missing_from" }, { status: 400 });
  }

  const environment = resolveEnvironment(request);
  const result = await recordCampaignCommunicationReply(
    {
      communicationId,
      campaignId: (data.campaign_id || payload.campaign_id || "").trim() || undefined,
      fromEmail,
      fromName,
      subject: (data.subject || payload.subject || "").trim(),
      body: (
        data.text ||
        data.body ||
        payload.text ||
        payload.body ||
        ""
      ).trim(),
      source: "webhook",
      providerMessageId:
        (data.email_id ||
          data.message_id ||
          payload.email_id ||
          payload.message_id ||
          ""
        ).trim() || null,
      occurredAt: data.created_at || payload.created_at || new Date(),
      createdBy: "resend-webhook",
    },
    environment,
  );

  if (!result.ok) {
    const status =
      result.error === "communication_not_found" ||
      result.error === "campaign_mismatch"
        ? 404
        : 400;
    return NextResponse.json({ error: result.error }, { status });
  }

  return NextResponse.json({
    ok: true,
    duplicate: result.duplicate,
    reply_id: result.reply.id,
    contact_id: result.contact.id,
    contact_created: result.created,
    environment,
  });
}

export async function GET() {
  return NextResponse.json({
    ok: true,
    service: "resend-inbound-stub",
    secret_configured: Boolean(process.env.RESEND_WEBHOOK_SECRET?.trim()),
    hint: "POST JSON with data.communication_id + from (+ subject/text). Optional ?env=live|sandbox.",
  });
}
