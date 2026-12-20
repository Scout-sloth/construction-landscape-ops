import { newId } from "@/lib/db";
import type { AppEnvironment } from "@/lib/environment";
import {
  parseFromHeader,
  upsertContactByEmail,
} from "@/lib/email/inbound-reply";
import { envSql } from "@/lib/repo";
import type {
  ClientEmailReply,
  ClientEmailSend,
  ClientEmailSendSource,
  Contact,
} from "@/lib/types";

export type RecordClientEmailReplyInput = {
  sendId: string;
  fromEmail: string;
  fromName?: string;
  subject?: string;
  body?: string;
  providerMessageId?: string | null;
  occurredAt?: Date | string | null;
  createdBy?: string;
};

export type RecordClientEmailReplyResult =
  | {
      ok: true;
      reply: ClientEmailReply;
      contact: Contact;
      created: boolean;
      duplicate: boolean;
    }
  | { ok: false; error: string };

function normalizeEmail(value: string): string {
  return value.trim().toLowerCase();
}

export async function createClientMailSend(
  input: {
    id: string;
    contactId: string;
    projectId?: string | null;
    source: ClientEmailSendSource;
    subject: string;
    body: string;
    createdBy: string;
  },
  environment?: AppEnvironment,
): Promise<void> {
  await envSql(
    (t) => ({
      text: `insert into ${t.contact_email_sends}
        (id, contact_id, project_id, source, subject, body, created_by)
       values ($1,$2,$3,$4,$5,$6,$7)`,
      params: [
        input.id,
        input.contactId,
        input.projectId ?? null,
        input.source,
        input.subject,
        input.body,
        input.createdBy,
      ],
    }),
    environment,
  );
}

export async function markClientMailSendDelivered(
  sendId: string,
  providerMessageId: string,
  environment?: AppEnvironment,
): Promise<void> {
  await envSql(
    (t) => ({
      text: `update ${t.contact_email_sends}
             set provider_message_id = $2, sent_at = now()
             where id = $1`,
      params: [sendId, providerMessageId],
    }),
    environment,
  );
}

export async function deleteClientMailSend(
  sendId: string,
  environment?: AppEnvironment,
): Promise<void> {
  await envSql(
    (t) => ({
      text: `delete from ${t.contact_email_sends} where id = $1`,
      params: [sendId],
    }),
    environment,
  );
}

export async function findClientMailSend(
  sendId: string,
  environment?: AppEnvironment,
): Promise<ClientEmailSend | null> {
  const rows = await envSql<ClientEmailSend>(
    (t) => ({
      text: `select * from ${t.contact_email_sends} where id = $1`,
      params: [sendId],
    }),
    environment,
  );
  return rows[0] ?? null;
}

export async function listClientEmailRepliesForContact(
  contactId: string,
  environment?: AppEnvironment,
): Promise<ClientEmailReply[]> {
  return envSql<ClientEmailReply>(
    (t) => ({
      text: `select r.*,
                    s.source as send_source,
                    s.subject as send_subject,
                    rc.name as replier_contact_name
             from ${t.contact_email_replies} r
             join ${t.contact_email_sends} s on s.id = r.send_id
             left join ${t.contacts} rc on rc.id = r.replier_contact_id
             left join ${t.contacts} page_contact on page_contact.id = $1
             where r.contact_id = $1
                or r.replier_contact_id = $1
                or (
                  trim(page_contact.email) <> ''
                  and lower(trim(r.from_email)) = lower(trim(page_contact.email))
                )
             order by r.occurred_at desc, r.created_at desc`,
      params: [contactId],
    }),
    environment,
  );
}

function escapeLikePattern(value: string): string {
  return value.replaceAll("\\", "\\\\").replaceAll("%", "\\%").replaceAll("_", "\\_");
}

async function replyInteractionExists(
  contactId: string,
  replyId: string,
  environment?: AppEnvironment,
): Promise<boolean> {
  const marker = `(reply ${replyId})`;
  const rows = await envSql<{ id: string }>(
    (t) => ({
      text: `select id from ${t.contact_interactions}
             where contact_id = $1
               and type = 'email'
               and summary like $2 escape '\\'
             limit 1`,
      params: [contactId, `%${escapeLikePattern(marker)}`],
    }),
    environment,
  );
  return Boolean(rows[0]);
}

async function logReplyInteraction(
  input: {
    contactId: string;
    subject: string;
    body: string;
    replyId: string;
    createdBy: string;
    occurredAt: string;
  },
  environment?: AppEnvironment,
) {
  const head = input.subject.trim() || "(no subject)";
  const fullBody = input.body.replace(/\s+/g, " ").trim();
  const summary = fullBody
    ? `Email reply: ${head} — ${fullBody} (reply ${input.replyId})`
    : `Email reply: ${head} (reply ${input.replyId})`;

  await envSql(
    (t) => ({
      text: `insert into ${t.contact_interactions}
        (id, contact_id, type, occurred_at, summary, created_by)
       values ($1,$2,'email',$3,$4,$5)`,
      params: [
        newId(),
        input.contactId,
        input.occurredAt,
        summary,
        input.createdBy,
      ],
    }),
    environment,
  );
}

/**
 * Attach an inbound reply to a CRM/project/Integrations send. The reply
 * shows on the original client; the From sender is upserted as a CRM client.
 */
export async function recordClientEmailReply(
  input: RecordClientEmailReplyInput,
  environment?: AppEnvironment,
): Promise<RecordClientEmailReplyResult> {
  const fromEmail = normalizeEmail(input.fromEmail);
  if (!fromEmail || !fromEmail.includes("@")) {
    return { ok: false, error: "invalid_email" };
  }

  const sendId = input.sendId.trim();
  if (!sendId) {
    return { ok: false, error: "missing_communication" };
  }

  const providerMessageId = (input.providerMessageId ?? "").trim() || null;
  if (providerMessageId) {
    const prior = await envSql<ClientEmailReply>(
      (t) => ({
        text: `select * from ${t.contact_email_replies}
               where provider_message_id = $1
               limit 1`,
        params: [providerMessageId],
      }),
      environment,
    );
    if (prior[0]) {
      const contactRows = prior[0].replier_contact_id
        ? await envSql<Contact>(
            (t, env) => ({
              text: `select c.*, $2::text as environment
                     from ${t.contacts} c where c.id = $1`,
              params: [prior[0].replier_contact_id, env],
            }),
            environment,
          )
        : [];
      if (contactRows[0]) {
        await ensureReplyInteractions(prior[0], environment);
        return {
          ok: true,
          reply: prior[0],
          contact: contactRows[0],
          created: false,
          duplicate: true,
        };
      }
    }
  }

  const send = await findClientMailSend(sendId, environment);
  if (!send) {
    return { ok: false, error: "send_not_found" };
  }

  const upsert = await upsertContactByEmail(
    {
      email: fromEmail,
      name: input.fromName,
      createdBy: input.createdBy,
      originNote: "Created from client email reply",
    },
    environment,
  );
  if ("error" in upsert) {
    return { ok: false, error: upsert.error };
  }

  const occurredAt =
    input.occurredAt instanceof Date
      ? input.occurredAt.toISOString()
      : typeof input.occurredAt === "string" && input.occurredAt.trim()
        ? new Date(input.occurredAt).toISOString()
        : new Date().toISOString();
  if (Number.isNaN(Date.parse(occurredAt))) {
    return { ok: false, error: "invalid_occurred_at" };
  }

  const replyId = newId();
  const fromName = (input.fromName ?? "").trim();
  const subject = (input.subject ?? "").trim();
  const body = (input.body ?? "").trim();
  const createdBy = (input.createdBy ?? "").trim() || "system";

  try {
    await envSql(
      (t) => ({
        text: `insert into ${t.contact_email_replies}
          (id, send_id, contact_id, replier_contact_id, from_email, from_name,
           subject, body, source, provider_message_id, occurred_at, created_by)
         values ($1,$2,$3,$4,$5,$6,$7,$8,'webhook',$9,$10,$11)`,
        params: [
          replyId,
          send.id,
          send.contact_id,
          upsert.contact.id,
          fromEmail,
          fromName || upsert.contact.name,
          subject,
          body,
          providerMessageId,
          occurredAt,
          createdBy,
        ],
      }),
      environment,
    );
  } catch (err) {
    if (providerMessageId) {
      const raced = await envSql<ClientEmailReply>(
        (t) => ({
          text: `select * from ${t.contact_email_replies}
                 where provider_message_id = $1
                 limit 1`,
          params: [providerMessageId],
        }),
        environment,
      );
      if (raced[0]) {
        await ensureReplyInteractions(raced[0], environment);
        return {
          ok: true,
          reply: raced[0],
          contact: upsert.contact,
          created: upsert.created,
          duplicate: true,
        };
      }
    }
    const message = err instanceof Error ? err.message : "insert_failed";
    console.error("[client-mail] insert failed:", message);
    return { ok: false, error: "insert_failed" };
  }

  await ensureReplyInteractions(
    {
      id: replyId,
      contact_id: send.contact_id,
      replier_contact_id: upsert.contact.id,
      subject,
      body,
      created_by: createdBy,
      occurred_at: occurredAt,
    },
    environment,
  );

  const reply: ClientEmailReply = {
    id: replyId,
    send_id: send.id,
    contact_id: send.contact_id,
    replier_contact_id: upsert.contact.id,
    replier_contact_name: upsert.contact.name,
    from_email: fromEmail,
    from_name: fromName || upsert.contact.name,
    subject,
    body,
    source: "webhook",
    provider_message_id: providerMessageId,
    occurred_at: occurredAt,
    created_by: createdBy,
    created_at: occurredAt,
    send_source: send.source,
    send_subject: send.subject,
  };

  return {
    ok: true,
    reply,
    contact: upsert.contact,
    created: upsert.created,
    duplicate: false,
  };
}

async function ensureReplyInteractions(
  reply: {
    id: string;
    contact_id: string;
    replier_contact_id: string | null;
    subject: string;
    body: string;
    created_by: string;
    occurred_at: string;
  },
  environment?: AppEnvironment,
) {
  const contactIds = [reply.contact_id];
  if (
    reply.replier_contact_id &&
    reply.replier_contact_id !== reply.contact_id
  ) {
    contactIds.push(reply.replier_contact_id);
  }
  const occurredValue = reply.occurred_at as string | Date;
  const occurredAt =
    occurredValue instanceof Date
      ? occurredValue.toISOString()
      : String(occurredValue);
  for (const contactId of contactIds) {
    if (await replyInteractionExists(contactId, reply.id, environment)) {
      continue;
    }
    await logReplyInteraction(
      {
        contactId,
        subject: reply.subject ?? "",
        body: reply.body ?? "",
        replyId: reply.id,
        createdBy: reply.created_by || "system",
        occurredAt,
      },
      environment,
    );
  }
}

export { parseFromHeader };
