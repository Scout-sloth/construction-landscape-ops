import { newId } from "@/lib/db";
import type { AppEnvironment } from "@/lib/environment";
import { envSql } from "@/lib/repo";
import type {
  CampaignCommunicationReply,
  CampaignCommunicationReplySource,
  Contact,
} from "@/lib/types";

export type RecordCampaignReplyInput = {
  communicationId: string;
  campaignId?: string;
  fromEmail: string;
  fromName?: string;
  subject?: string;
  body?: string;
  source: CampaignCommunicationReplySource;
  providerMessageId?: string | null;
  occurredAt?: Date | string | null;
  createdBy?: string;
};

export type RecordCampaignReplyResult =
  | {
      ok: true;
      reply: CampaignCommunicationReply;
      contact: Contact;
      created: boolean;
      duplicate: boolean;
    }
  | { ok: false; error: string };

function normalizeEmail(value: string): string {
  return value.trim().toLowerCase();
}

function displayNameFromEmail(email: string): string {
  const local = email.split("@")[0]?.trim() ?? "";
  if (!local) return "Campaign reply";
  return local
    .replace(/[._+-]+/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/\b\w/g, (ch) => ch.toUpperCase());
}

/**
 * Find a contact by email (case-insensitive) or create a prospect so the
 * replier lands on the CRM clients list. First match wins — no unique index.
 */
export async function upsertContactByEmail(
  input: {
    email: string;
    name?: string;
    createdBy?: string;
    originNote?: string;
  },
  environment?: AppEnvironment,
): Promise<{ contact: Contact; created: boolean } | { error: string }> {
  const email = normalizeEmail(input.email);
  if (!email || !email.includes("@")) {
    return { error: "invalid_email" };
  }

  const existing = await envSql<Contact>(
    (t, env) => ({
      text: `select c.*, $2::text as environment
             from ${t.contacts} c
             where lower(trim(c.email)) = $1
             order by c.updated_at desc
             limit 1`,
      params: [email, env],
    }),
    environment,
  );

  if (existing[0]) {
    const name = (input.name ?? "").trim();
    if (name && !existing[0].name.trim()) {
      await envSql(
        (t) => ({
          text: `update ${t.contacts}
                 set name = $2, updated_at = now()
                 where id = $1`,
          params: [existing[0].id, name],
        }),
        environment,
      );
      return {
        contact: { ...existing[0], name },
        created: false,
      };
    }
    return { contact: existing[0], created: false };
  }

  const id = newId();
  const name =
    (input.name ?? "").trim() || displayNameFromEmail(email) || "Campaign reply";
  const createdBy = (input.createdBy ?? "").trim() || "system";

  await envSql(
    (t) => ({
      text: `insert into ${t.contacts}
        (id, name, company, email, phone, status, pipeline_stage, notes, created_by)
       values ($1,$2,'',$3,'','prospect','contacted',$4,$5)`,
      params: [
        id,
        name,
        email,
        (input.originNote ?? "").trim() || "Created from campaign email reply",
        createdBy,
      ],
    }),
    environment,
  );

  const created = await envSql<Contact>(
    (t, env) => ({
      text: `select c.*, $2::text as environment
             from ${t.contacts} c
             where c.id = $1`,
      params: [id, env],
    }),
    environment,
  );

  if (!created[0]) return { error: "create_failed" };
  return { contact: created[0], created: true };
}

function escapeLikePattern(value: string): string {
  return value.replaceAll("\\", "\\\\").replaceAll("%", "\\%").replaceAll("_", "\\_");
}

async function ensureCampaignReplyInteraction(
  reply: {
    id: string;
    contact_id: string | null;
    subject: string;
    body: string;
    created_by: string;
    occurred_at: string;
  },
  environment?: AppEnvironment,
) {
  if (!reply.contact_id) return;
  const marker = `(reply ${reply.id})`;
  const existing = await envSql<{ id: string }>(
    (t) => ({
      text: `select id from ${t.contact_interactions}
             where contact_id = $1
               and type = 'email'
               and summary like $2 escape '\\'
             limit 1`,
      params: [reply.contact_id, `%${escapeLikePattern(marker)}`],
    }),
    environment,
  );
  if (existing[0]) return;
  const occurredValue = reply.occurred_at as string | Date;
  const occurredAt =
    occurredValue instanceof Date
      ? occurredValue.toISOString()
      : String(occurredValue);
  await logReplyInteraction(
    {
      contactId: reply.contact_id,
      subject: reply.subject ?? "",
      body: reply.body ?? "",
      replyId: reply.id,
      createdBy: reply.created_by || "system",
      occurredAt,
    },
    environment,
  );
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
    ? `Campaign reply: ${head} — ${fullBody} (reply ${input.replyId})`
    : `Campaign reply: ${head} (reply ${input.replyId})`;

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
 * Persist a reply under a campaign communication, upsert the CRM contact,
 * and log a CRM email interaction. Idempotent when provider_message_id is set.
 */
export async function recordCampaignCommunicationReply(
  input: RecordCampaignReplyInput,
  environment?: AppEnvironment,
): Promise<RecordCampaignReplyResult> {
  const fromEmail = normalizeEmail(input.fromEmail);
  if (!fromEmail || !fromEmail.includes("@")) {
    return { ok: false, error: "invalid_email" };
  }

  const communicationId = input.communicationId.trim();
  if (!communicationId) {
    return { ok: false, error: "missing_communication" };
  }

  const providerMessageId = (input.providerMessageId ?? "").trim() || null;
  if (providerMessageId) {
    const prior = await envSql<CampaignCommunicationReply>(
      (t) => ({
        text: `select * from ${t.campaign_communication_replies}
               where provider_message_id = $1
               limit 1`,
        params: [providerMessageId],
      }),
      environment,
    );
    if (prior[0]) {
      const contactRows = prior[0].contact_id
        ? await envSql<Contact>(
            (t, env) => ({
              text: `select c.*, $2::text as environment
                     from ${t.contacts} c where c.id = $1`,
              params: [prior[0].contact_id, env],
            }),
            environment,
          )
        : [];
      if (contactRows[0]) {
        await ensureCampaignReplyInteraction(prior[0], environment);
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

  const rows = await envSql<{ id: string; campaign_id: string }>(
    (t) => ({
      text: `select id, campaign_id from ${t.campaign_communications}
             where id = $1`,
      params: [communicationId],
    }),
    environment,
  );
  const communication = rows[0];
  if (!communication) {
    return { ok: false, error: "communication_not_found" };
  }

  if (
    input.campaignId &&
    input.campaignId.trim() &&
    input.campaignId.trim() !== communication.campaign_id
  ) {
    return { ok: false, error: "campaign_mismatch" };
  }

  const upsert = await upsertContactByEmail(
    {
      email: fromEmail,
      name: input.fromName,
      createdBy: input.createdBy,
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
        text: `insert into ${t.campaign_communication_replies}
          (id, communication_id, campaign_id, contact_id, from_email, from_name,
           subject, body, source, provider_message_id, occurred_at, created_by)
         values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)`,
        params: [
          replyId,
          communication.id,
          communication.campaign_id,
          upsert.contact.id,
          fromEmail,
          fromName || upsert.contact.name,
          subject,
          body,
          input.source,
          providerMessageId,
          occurredAt,
          createdBy,
        ],
      }),
      environment,
    );
  } catch (err) {
    // Unique provider_message_id race → treat as duplicate.
    if (providerMessageId) {
      const raced = await envSql<CampaignCommunicationReply>(
        (t) => ({
          text: `select * from ${t.campaign_communication_replies}
                 where provider_message_id = $1
                 limit 1`,
          params: [providerMessageId],
        }),
        environment,
      );
      if (raced[0]) {
        await ensureCampaignReplyInteraction(raced[0], environment);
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
    console.error("[inbound-reply] insert failed:", message);
    return { ok: false, error: "insert_failed" };
  }

  await ensureCampaignReplyInteraction(
    {
      id: replyId,
      contact_id: upsert.contact.id,
      subject,
      body,
      created_by: createdBy,
      occurred_at: occurredAt,
    },
    environment,
  );

  const reply: CampaignCommunicationReply = {
    id: replyId,
    communication_id: communication.id,
    campaign_id: communication.campaign_id,
    contact_id: upsert.contact.id,
    contact_name: upsert.contact.name,
    from_email: fromEmail,
    from_name: fromName || upsert.contact.name,
    subject,
    body,
    source: input.source,
    provider_message_id: providerMessageId,
    occurred_at: occurredAt,
    created_by: createdBy,
    created_at: occurredAt,
  };

  return {
    ok: true,
    reply,
    contact: upsert.contact,
    created: upsert.created,
    duplicate: false,
  };
}

/** Parse "Name <email@x.com>" or bare email into parts. */
export function parseFromHeader(raw: string): { email: string; name: string } {
  const value = raw.trim();
  const angled = value.match(/^(.*?)\s*<([^>]+)>\s*$/);
  if (angled) {
    return {
      name: angled[1].replace(/^["']|["']$/g, "").trim(),
      email: angled[2].trim(),
    };
  }
  return { email: value, name: "" };
}

/** Campaign replies that belong on this client's Email replies panel. */
export async function listCampaignRepliesForContact(
  contactId: string,
  environment?: AppEnvironment,
): Promise<CampaignCommunicationReply[]> {
  return envSql<CampaignCommunicationReply>(
    (t) => ({
      text: `select r.*,
                    c.name as contact_name,
                    camp.name as campaign_name
             from ${t.campaign_communication_replies} r
             left join ${t.contacts} c on c.id = r.contact_id
             left join ${t.campaigns} camp on camp.id = r.campaign_id
             left join ${t.contacts} page_contact on page_contact.id = $1
             where r.contact_id = $1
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
