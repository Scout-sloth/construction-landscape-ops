import { Resend } from "resend";
import {
  findClientMailSend,
  recordClientEmailReply,
} from "@/lib/email/client-mail";
import {
  parseFromHeader,
  recordCampaignCommunicationReply,
} from "@/lib/email/inbound-reply";
import { envSql } from "@/lib/repo";
import {
  parseInboundReplyAddress,
  type ParsedInboundAddress,
} from "@/lib/email/inbound-address";
import {
  isAppEnvironment,
  type AppEnvironment,
} from "@/lib/environment";

export type ResendInboundData = {
  email_id?: string;
  from?: string;
  to?: string[] | string;
  cc?: string[] | string;
  bcc?: string[] | string;
  subject?: string;
  created_at?: string;
  // MVP / stub fields (not in real Resend payloads)
  communication_id?: string;
  campaign_id?: string;
  from_email?: string;
  from_name?: string;
  text?: string;
  body?: string;
  html?: string;
  message_id?: string;
};

function htmlToPlainText(html: string): string {
  return html
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/(p|div|tr|li|h[1-6])>/gi, "\n")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&#39;/g, "'")
    .replace(/&quot;/gi, '"')
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .replace(/[ \t]{2,}/g, " ")
    .trim();
}

function firstNonEmpty(...values: Array<string | undefined>): string {
  for (const value of values) {
    if (typeof value === "string" && value.trim()) return value;
  }
  return "";
}

export type ResendInboundEvent = {
  type?: string;
  created_at?: string;
  data?: ResendInboundData;
  // Flat MVP shape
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
  to?: string[] | string;
};

export type AuthorizeResult =
  | { ok: true; verified: "svix" | "bearer" | "open" }
  | { ok: false; status: 401 | 400; error: string };

/**
 * When RESEND_WEBHOOK_SECRET is set, require a valid Resend/Svix signature
 * (svix-id / svix-timestamp / svix-signature) over the raw body. Bearer /
 * x-resend-webhook-secret matching the same secret remains allowed for
 * local stub POSTs without Svix headers.
 */
export function authorizeResendWebhook(
  request: Request,
  rawBody: string,
): AuthorizeResult {
  const secret = process.env.RESEND_WEBHOOK_SECRET?.trim() ?? "";
  if (!secret) {
    return { ok: true, verified: "open" };
  }

  const svixId = request.headers.get("svix-id")?.trim() ?? "";
  const svixTimestamp = request.headers.get("svix-timestamp")?.trim() ?? "";
  const svixSignature = request.headers.get("svix-signature")?.trim() ?? "";

  if (svixId && svixTimestamp && svixSignature) {
    try {
      const apiKey = process.env.RESEND_API_KEY?.trim() || "re_webhook_verify";
      const resend = new Resend(apiKey);
      resend.webhooks.verify({
        payload: rawBody,
        headers: {
          id: svixId,
          timestamp: svixTimestamp,
          signature: svixSignature,
        },
        webhookSecret: secret,
      });
      return { ok: true, verified: "svix" };
    } catch {
      return { ok: false, status: 400, error: "invalid_signature" };
    }
  }

  const bearer = request.headers.get("authorization")?.trim() ?? "";
  if (bearer.toLowerCase().startsWith("bearer ")) {
    if (bearer.slice(7).trim() === secret) {
      return { ok: true, verified: "bearer" };
    }
    return { ok: false, status: 401, error: "unauthorized" };
  }

  const header = request.headers.get("x-resend-webhook-secret")?.trim() ?? "";
  if (header === secret) {
    return { ok: true, verified: "bearer" };
  }

  return { ok: false, status: 401, error: "unauthorized" };
}

export function resolveEnvironmentHint(
  request: Request,
  parsedAddress: ParsedInboundAddress | null,
): AppEnvironment {
  if (parsedAddress) return parsedAddress.environment;
  const url = new URL(request.url);
  const fromQuery = url.searchParams.get("env")?.trim() ?? "";
  if (isAppEnvironment(fromQuery)) return fromQuery;
  const fromHeader = request.headers.get("x-plotline-env")?.trim() ?? "";
  if (isAppEnvironment(fromHeader)) return fromHeader;
  return "live";
}

async function fetchReceivedEmailBody(emailId: string): Promise<{
  text: string;
  subject: string;
  from: string;
  to: string[];
  createdAt?: string;
} | null> {
  const apiKey = process.env.RESEND_API_KEY?.trim();
  if (!apiKey || !emailId.trim()) return null;

  try {
    const resend = new Resend(apiKey);
    const { data, error } = await resend.emails.receiving.get(emailId.trim());
    if (error || !data) {
      console.error(
        "[resend-inbound] receiving.get failed:",
        error?.message ?? "no_data",
      );
      return null;
    }

    const text =
      (typeof data.text === "string" && data.text.trim()
        ? data.text
        : "") ||
      (typeof data.html === "string" ? htmlToPlainText(data.html) : "") ||
      "";
    const to = Array.isArray(data.to)
      ? data.to.map(String)
      : data.to
        ? [String(data.to)]
        : [];

    return {
      text,
      subject: typeof data.subject === "string" ? data.subject : "",
      from: typeof data.from === "string" ? data.from : "",
      to,
      createdAt:
        typeof data.created_at === "string" ? data.created_at : undefined,
    };
  } catch (err) {
    const message = err instanceof Error ? err.message : "receiving_failed";
    console.error("[resend-inbound] receiving.get error:", message);
    return null;
  }
}

function asAddressList(
  value: string | string[] | null | undefined,
): string[] {
  if (!value) return [];
  return Array.isArray(value) ? value.map(String) : [String(value)];
}

/**
 * Map a Resend email.received (or MVP stub) payload onto campaign Log reply
 * when the route id is a campaign communication, or onto the client-mail
 * reply path when it is a CRM/project/Integrations send id.
 */
export async function ingestResendInboundEvent(
  payload: ResendInboundEvent,
  environment: AppEnvironment,
): Promise<
  | {
      ok: true;
      duplicate: boolean;
      reply_id: string;
      contact_id: string;
      contact_created: boolean;
      environment: AppEnvironment;
      route: "campaign" | "client";
      ignored?: undefined;
    }
  | { ok: true; ignored: true; reason: string }
  | { ok: false; error: string; status: number }
> {
  const type = (payload.type ?? "email.received").trim();
  if (type && type !== "email.received") {
    return { ok: true, ignored: true, reason: `unsupported_type:${type}` };
  }

  const data = payload.data ?? {};
  const emailId = (
    data.email_id ||
    payload.email_id ||
    data.message_id ||
    payload.message_id ||
    ""
  ).trim();

  let fetched: Awaited<ReturnType<typeof fetchReceivedEmailBody>> = null;
  if (
    emailId &&
    !(
      data.text ||
      data.body ||
      data.html ||
      payload.text ||
      payload.body ||
      payload.html
    )
  ) {
    fetched = await fetchReceivedEmailBody(emailId);
  }

  const toAddresses = [
    ...asAddressList(data.to),
    ...asAddressList(payload.to),
    ...asAddressList(data.cc),
    ...asAddressList(fetched?.to),
  ];
  const parsedAddress = parseInboundReplyAddress(toAddresses);

  const communicationId = (
    parsedAddress?.communicationId ||
    data.communication_id ||
    payload.communication_id ||
    ""
  ).trim();

  if (!communicationId) {
    return {
      ok: false,
      error: "missing_communication_id",
      status: 400,
    };
  }

  const env = parsedAddress?.environment ?? environment;

  const fromRaw =
    data.from ||
    payload.from ||
    fetched?.from ||
    data.from_email ||
    payload.from_email ||
    "";
  const parsedFrom = parseFromHeader(fromRaw);
  const fromEmail = (
    parsedFrom.email ||
    data.from_email ||
    payload.from_email ||
    ""
  ).trim();
  const fromName = (
    parsedFrom.name ||
    data.from_name ||
    payload.from_name ||
    ""
  ).trim();

  if (!fromEmail) {
    return { ok: false, error: "missing_from", status: 400 };
  }

  const subject = (
    data.subject ||
    payload.subject ||
    fetched?.subject ||
    ""
  ).trim();
  const plainBody = firstNonEmpty(
    data.text,
    data.body,
    payload.text,
    payload.body,
    fetched?.text,
  );
  const htmlBody = firstNonEmpty(data.html, payload.html);
  const body = (plainBody || (htmlBody ? htmlToPlainText(htmlBody) : "")).trim();

  const occurredAt =
    data.created_at ||
    payload.created_at ||
    fetched?.createdAt ||
    new Date();

  const campaignRows = await envSql<{ id: string }>(
    (t) => ({
      text: `select id from ${t.campaign_communications} where id = $1`,
      params: [communicationId],
    }),
    env,
  );

  if (campaignRows[0]) {
    const result = await recordCampaignCommunicationReply(
      {
        communicationId,
        campaignId:
          (data.campaign_id || payload.campaign_id || "").trim() || undefined,
        fromEmail,
        fromName,
        subject,
        body,
        source: "webhook",
        providerMessageId: emailId || null,
        occurredAt,
        createdBy: "resend-webhook",
      },
      env,
    );

    if (!result.ok) {
      const status =
        result.error === "communication_not_found" ||
        result.error === "campaign_mismatch"
          ? 404
          : 400;
      return { ok: false, error: result.error, status };
    }

    return {
      ok: true,
      duplicate: result.duplicate,
      reply_id: result.reply.id,
      contact_id: result.contact.id,
      contact_created: result.created,
      environment: env,
      route: "campaign",
    };
  }

  const clientSend = await findClientMailSend(communicationId, env);
  if (!clientSend) {
    return { ok: false, error: "communication_not_found", status: 404 };
  }

  const clientResult = await recordClientEmailReply(
    {
      sendId: communicationId,
      fromEmail,
      fromName,
      subject,
      body,
      providerMessageId: emailId || null,
      occurredAt,
      createdBy: "resend-webhook",
    },
    env,
  );

  if (!clientResult.ok) {
    const status =
      clientResult.error === "send_not_found" ? 404 : 400;
    return { ok: false, error: clientResult.error, status };
  }

  return {
    ok: true,
    duplicate: clientResult.duplicate,
    reply_id: clientResult.reply.id,
    contact_id: clientResult.contact.id,
    contact_created: clientResult.created,
    environment: env,
    route: "client",
  };
}
