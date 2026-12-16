import { NextResponse } from "next/server";
import {
  getInboundReplyDomain,
  parseInboundReplyAddress,
} from "@/lib/email/inbound-address";
import {
  authorizeResendWebhook,
  ingestResendInboundEvent,
  resolveEnvironmentHint,
  type ResendInboundEvent,
} from "@/lib/email/resend-inbound";

/**
 * Resend inbound webhook for campaign and client-mail email replies.
 *
 * Real Resend events: type email.received (metadata only) + Svix signature
 * headers when RESEND_WEBHOOK_SECRET is set. Body is fetched via Receiving API.
 * Routing uses Reply-To plus-addressing
 * (plotline+{env}+{routeId}@{RESEND_INBOUND_DOMAIN}). routeId is a campaign
 * communication id, or a CRM/project/Integrations send id.
 *
 * Local MVP stub still accepted when secret is unset, or with Bearer /
 * x-resend-webhook-secret matching the secret:
 *   POST /api/webhooks/resend?env=sandbox
 *   { "type":"email.received", "data": { "communication_id":"…", "from":"…", "text":"…" } }
 */
export async function POST(request: Request) {
  const rawBody = await request.text();
  const auth = authorizeResendWebhook(request, rawBody);
  if (!auth.ok) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  let payload: ResendInboundEvent;
  try {
    payload = JSON.parse(rawBody) as ResendInboundEvent;
  } catch {
    return NextResponse.json({ error: "invalid_json" }, { status: 400 });
  }

  const data = payload.data ?? {};
  const parsedAddress = parseInboundReplyAddress([
    ...(Array.isArray(data.to) ? data.to : data.to ? [data.to] : []),
    ...(Array.isArray(payload.to) ? payload.to : payload.to ? [payload.to] : []),
    ...(Array.isArray(data.cc) ? data.cc : data.cc ? [data.cc] : []),
  ]);
  const environment = resolveEnvironmentHint(request, parsedAddress);

  const result = await ingestResendInboundEvent(payload, environment);
  if (!result.ok) {
    return NextResponse.json({ error: result.error }, { status: result.status });
  }
  if (result.ignored) {
    return NextResponse.json({ ok: true, ignored: true, reason: result.reason });
  }

  return NextResponse.json({
    ok: true,
    duplicate: result.duplicate,
    reply_id: result.reply_id,
    contact_id: result.contact_id,
    contact_created: result.contact_created,
    environment: result.environment,
    route: result.route,
    verified: auth.verified,
  });
}

export async function GET() {
  return NextResponse.json({
    ok: true,
    service: "resend-inbound",
    secret_configured: Boolean(process.env.RESEND_WEBHOOK_SECRET?.trim()),
    inbound_domain: getInboundReplyDomain() || null,
    hint:
      "POST email.received (Svix-signed when RESEND_WEBHOOK_SECRET is set). Route via plotline+{env}+{routeId}@{RESEND_INBOUND_DOMAIN} or stub data.communication_id. routeId is a campaign communication or a client-mail send.",
  });
}
