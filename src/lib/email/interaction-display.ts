import { sql } from "@/lib/db";
import { envSql } from "@/lib/repo";
import type {
  CampaignCommunicationReply,
  ClientEmailReply,
  ContactInteraction,
} from "@/lib/types";

export type EmailInteractionDisplay = {
  sender: string;
  subject: string;
  body: string;
};

type ParsedEmailSummary = {
  kind: "send" | "reply";
  marker: "id" | "reply" | null;
  markerId: string | null;
  subject: string;
  snippet: string;
};

const SEND_PREFIX = "Email:";
const REPLY_PREFIXES = ["Email reply:", "Campaign reply:"] as const;
const MARKER_RE = /\s+\((id|reply)\s+([^)]+)\)\s*$/;

/**
 * Generated email interactions store
 * `Email: {subject} — {snippet} (id {messageId})` or the reply equivalent.
 * Manual email notes do not use that shape and stay on the raw summary.
 */
export function parseEmailInteractionSummary(
  summary: string,
): ParsedEmailSummary | null {
  const raw = trimmed(summary);
  let kind: ParsedEmailSummary["kind"] | null = null;
  let rest = raw;
  if (raw.startsWith(SEND_PREFIX)) {
    kind = "send";
    rest = raw.slice(SEND_PREFIX.length).trim();
  } else {
    const replyPrefix = REPLY_PREFIXES.find((prefix) => raw.startsWith(prefix));
    if (!replyPrefix) return null;
    kind = "reply";
    rest = raw.slice(replyPrefix.length).trim();
  }

  const marker = rest.match(MARKER_RE);
  if (marker?.index != null) {
    rest = rest.slice(0, marker.index).trim();
  }

  const splitAt = rest.indexOf(" — ");
  const subject = (splitAt >= 0 ? rest.slice(0, splitAt) : rest).trim();
  const snippet = splitAt >= 0 ? rest.slice(splitAt + 3).trim() : "";
  return {
    kind,
    marker: marker ? (marker[1] as "id" | "reply") : null,
    markerId: marker?.[2]?.trim() || null,
    subject: subject || "(no subject)",
    snippet,
  };
}

function trimmed(value: unknown): string {
  if (typeof value === "string") return value.trim();
  if (value == null) return "";
  return String(value).trim();
}

function occurredMs(value: string | Date): number {
  const ms = new Date(value).getTime();
  return Number.isNaN(ms) ? 0 : ms;
}

type HistoryReply = {
  id: string;
  contact_id: string | null;
  subject: string;
  body?: string;
  occurred_at: string;
  created_by: string;
  created_at: string;
  summaryPrefix: "Email reply:" | "Campaign reply:";
};

/**
 * Interaction history is read from contact_interactions. A stored inbound
 * reply still belongs on that list when its history row was never written.
 */
export function historyWithClientReplies(
  interactions: ContactInteraction[],
  replies: ClientEmailReply[],
  campaignReplies: CampaignCommunicationReply[] = [],
): ContactInteraction[] {
  const seen = new Set<string>();
  for (const item of interactions) {
    const parsed = parseEmailInteractionSummary(item.summary ?? "");
    if (parsed?.kind === "reply" && parsed.markerId) {
      seen.add(parsed.markerId);
    }
  }

  const extras: ContactInteraction[] = [];
  const pending: HistoryReply[] = [
    ...replies.map((reply) => ({
      id: reply.id,
      contact_id: reply.contact_id,
      subject: reply.subject,
      body: reply.body,
      occurred_at: reply.occurred_at,
      created_by: reply.created_by,
      created_at: reply.created_at,
      summaryPrefix: "Email reply:" as const,
    })),
    ...campaignReplies.map((reply) => ({
      id: reply.id,
      contact_id: reply.contact_id,
      subject: reply.subject,
      body: reply.body,
      occurred_at: reply.occurred_at,
      created_by: reply.created_by,
      created_at: reply.created_at,
      summaryPrefix: "Campaign reply:" as const,
    })),
  ];
  for (const reply of pending) {
    if (!reply.id || seen.has(reply.id)) continue;
    seen.add(reply.id);
    const subject = trimmed(reply.subject) || "(no subject)";
    const body = (reply.body ?? "").replace(/\s+/g, " ").trim();
    extras.push({
      id: `reply:${reply.id}`,
      contact_id: reply.contact_id ?? "",
      type: "email",
      occurred_at: reply.occurred_at,
      summary: body
        ? `${reply.summaryPrefix} ${subject} — ${body} (reply ${reply.id})`
        : `${reply.summaryPrefix} ${subject} (reply ${reply.id})`,
      created_by: reply.created_by || "system",
      created_at: reply.created_at || reply.occurred_at,
    });
  }

  return [...interactions, ...extras].sort((a, b) => {
    const byOccurred = occurredMs(b.occurred_at) - occurredMs(a.occurred_at);
    if (byOccurred !== 0) return byOccurred;
    return occurredMs(b.created_at) - occurredMs(a.created_at);
  });
}

function senderLabel(
  displayName: string | null | undefined,
  username: string | null | undefined,
  createdBy: string,
): string {
  const name = displayName?.trim();
  if (name) return name;
  const user = username?.trim();
  if (user) return user;
  if (createdBy === "system:scheduled") return "Scheduled send";
  return "Plotline";
}

function replySender(
  fromName: string | null | undefined,
  contactName: string | null | undefined,
  fromEmail: string | null | undefined,
): string {
  return (
    fromName?.trim() ||
    contactName?.trim() ||
    fromEmail?.trim() ||
    "Client"
  );
}

/**
 * Build the client-page view of generated email interactions.
 * Sends show the app user. Replies show the client who wrote back.
 * The provider id stays off the page. The body comes from the stored
 * send or reply when that row exists, otherwise from the summary snippet.
 */
export async function describeEmailInteractions(
  interactions: ContactInteraction[],
): Promise<Map<string, EmailInteractionDisplay>> {
  const displays = new Map<string, EmailInteractionDisplay>();
  try {
    return await buildEmailInteractionDisplays(interactions, displays);
  } catch (error) {
    const message = error instanceof Error ? error.message : "display_failed";
    console.error("[crm] email interaction display failed:", message);
    return displays;
  }
}

async function buildEmailInteractionDisplays(
  interactions: ContactInteraction[],
  displays: Map<string, EmailInteractionDisplay>,
): Promise<Map<string, EmailInteractionDisplay>> {
  const parsedRows = interactions.flatMap((item) => {
    if (item.type !== "email") return [];
    const parsed = parseEmailInteractionSummary(item.summary ?? "");
    return parsed ? [{ item, parsed }] : [];
  });
  if (parsedRows.length === 0) return displays;

  const messageIds = [
    ...new Set(
      parsedRows
        .filter((row) => row.parsed.kind === "send" && row.parsed.markerId)
        .map((row) => row.parsed.markerId as string),
    ),
  ];
  const replyIds = [
    ...new Set(
      parsedRows
        .filter((row) => row.parsed.kind === "reply" && row.parsed.markerId)
        .map((row) => row.parsed.markerId as string),
    ),
  ];
  const userIds = [
    ...new Set(
      parsedRows
        .filter((row) => row.parsed.kind === "send")
        .map((row) => row.item.created_by)
        .filter((id) => id && !id.startsWith("system")),
    ),
  ];

  const sends = messageIds.length
    ? await envSql<{
        provider_message_id: string;
        subject: string;
        body: string;
        created_by: string;
      }>((t) => ({
        text: `select provider_message_id, subject, body, created_by
               from ${t.contact_email_sends}
               where provider_message_id = any($1::text[])`,
        params: [messageIds],
      })).catch((error: unknown) => {
        const message = error instanceof Error ? error.message : "query_failed";
        console.error("[crm] email send lookup failed:", message);
        return [];
      })
    : [];
  const sendByMessage = new Map(
    sends.map((row) => [row.provider_message_id, row]),
  );

  const clientReplies = replyIds.length
    ? await envSql<{
        id: string;
        from_name: string;
        from_email: string;
        subject: string;
        body: string;
        contact_name: string | null;
      }>((t) => ({
        text: `select r.id, r.from_name, r.from_email, r.subject, r.body,
                      c.name as contact_name
               from ${t.contact_email_replies} r
               left join ${t.contacts} c on c.id = r.replier_contact_id
               where r.id = any($1::text[])`,
        params: [replyIds],
      })).catch((error: unknown) => {
        const message = error instanceof Error ? error.message : "query_failed";
        console.error("[crm] client reply lookup failed:", message);
        return [];
      })
    : [];
  const campaignReplies = replyIds.length
    ? await envSql<{
        id: string;
        from_name: string;
        from_email: string;
        subject: string;
        body: string;
        contact_name: string | null;
      }>((t) => ({
        text: `select r.id, r.from_name, r.from_email, r.subject, r.body,
                      c.name as contact_name
               from ${t.campaign_communication_replies} r
               left join ${t.contacts} c on c.id = r.contact_id
               where r.id = any($1::text[])`,
        params: [replyIds],
      })).catch((error: unknown) => {
        const message = error instanceof Error ? error.message : "query_failed";
        console.error("[crm] campaign reply lookup failed:", message);
        return [];
      })
    : [];
  const replyById = new Map(
    [...campaignReplies, ...clientReplies].map((row) => [row.id, row]),
  );

  const users = userIds.length
    ? await sql<{ id: string; display_name: string; username: string }>(
        `select id, display_name, username
         from public.users
         where id = any($1::text[])`,
        [userIds],
      ).catch((error: unknown) => {
        const message = error instanceof Error ? error.message : "query_failed";
        console.error("[crm] email sender lookup failed:", message);
        return [];
      })
    : [];
  const userById = new Map(users.map((row) => [row.id, row]));

  for (const { item, parsed } of parsedRows) {
    if (parsed.kind === "reply") {
      const reply = parsed.markerId ? replyById.get(parsed.markerId) : undefined;
      displays.set(item.id, {
        sender: reply
          ? replySender(reply.from_name, reply.contact_name, reply.from_email)
          : "Client",
        subject: trimmed(reply?.subject) || parsed.subject,
        body: (reply?.body ?? "").trim() || parsed.snippet,
      });
      continue;
    }

    const send = parsed.markerId
      ? sendByMessage.get(parsed.markerId)
      : undefined;
    const createdBy = send?.created_by || item.created_by;
    const user = userById.get(createdBy);
    displays.set(item.id, {
      sender: senderLabel(user?.display_name, user?.username, createdBy),
      subject: trimmed(send?.subject) || parsed.subject,
      body: trimmed(send?.body) || parsed.snippet,
    });
  }

  return displays;
}
