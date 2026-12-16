/**
 * Smoke client-mail reply tables, plus-address format, and campaign reply path.
 * Run: node scripts/smoke-client-mail-replies.mjs
 */
import { readFile } from "node:fs/promises";
import path from "node:path";
import { PGlite } from "@electric-sql/pglite";
import { repairMissingMigrationRelations } from "./migration-integrity.mjs";

const root = process.cwd();
const db = new PGlite(path.join(root, ".pglite"));

function id() {
  return crypto.randomUUID();
}

const PLUS_RE =
  /^plotline\+(live|sandbox)\+([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/i;

function buildReplyTo(routeId, environment, domain) {
  return `plotline+${environment}+${routeId}@${domain}`;
}

function parsePlusAddress(raw) {
  const email = String(raw)
    .trim()
    .replace(/^.*<([^>]+)>.*$/, "$1")
    .toLowerCase();
  const at = email.lastIndexOf("@");
  if (at <= 0) return null;
  const local = email.slice(0, at);
  const match = local.match(PLUS_RE);
  if (!match) return null;
  return { environment: match[1].toLowerCase(), routeId: match[2].toLowerCase() };
}

async function migrate() {
  const { readdir } = await import("node:fs/promises");
  const migrationsDir = path.join(root, "migrations");
  const files = (await readdir(migrationsDir))
    .filter((f) => f.endsWith(".sql"))
    .sort();
  await db.exec(
    "create table if not exists schema_migrations (name text primary key)",
  );
  const done = new Set(
    (await db.query("select name from schema_migrations")).rows.map((r) => r.name),
  );
  for (const file of files.filter((f) => !done.has(f))) {
    const sql = await readFile(path.join(migrationsDir, file), "utf8");
    await db.transaction(async (tx) => {
      await tx.exec(sql);
      await tx.query("insert into schema_migrations (name) values ($1)", [file]);
    });
  }
  await repairMissingMigrationRelations({
    query: (text, params = []) => db.query(text, params),
    exec: (text) => db.exec(text),
    readMigration: (name) => readFile(path.join(migrationsDir, name), "utf8"),
  });
}

try {
  await migrate();

  const source = await readFile(
    path.join(root, "src/lib/email/inbound-address.ts"),
    "utf8",
  );
  if (
    !source.includes(
      "/^plotline\\+(live|sandbox)\\+([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/i",
    )
  ) {
    throw new Error("inbound-address plus-address regex drifted");
  }

  for (const schema of ["live", "sandbox"]) {
    for (const table of ["contact_email_sends", "contact_email_replies"]) {
      const found = await db.query(
        `select 1 as ok from information_schema.tables
         where table_schema = $1 and table_name = $2`,
        [schema, table],
      );
      if (found.rows.length === 0) {
        throw new Error(`missing ${schema}.${table}`);
      }
    }
  }

  const contactId = id();
  await db.query(
    `insert into sandbox.contacts (id, name, company, email, phone, status, pipeline_stage, notes)
     values ($1, 'Pat Client', '', 'pat.client@example.com', '', 'client', 'contacted', '')`,
    [contactId],
  );

  const sendId = id();
  await db.query(
    `insert into sandbox.contact_email_sends
      (id, contact_id, source, subject, body, created_by)
     values ($1, $2, 'client', 'Site visit', 'Can we meet Thursday?', 'smoke')`,
    [sendId, contactId],
  );

  const replyTo = buildReplyTo(sendId, "sandbox", "neezono.resend.app");
  const parsed = parsePlusAddress(`Plotline <${replyTo}>`);
  if (!parsed || parsed.routeId !== sendId || parsed.environment !== "sandbox") {
    throw new Error(`plus-address roundtrip failed: ${replyTo}`);
  }

  const replierId = id();
  await db.query(
    `insert into sandbox.contacts (id, name, company, email, phone, status, pipeline_stage, notes, created_by)
     values ($1, 'Ada Reply', '', 'ada.reply@example.com', '', 'prospect', 'contacted',
             'Created from client email reply', 'smoke')`,
    [replierId],
  );

  const replyId = id();
  await db.query(
    `insert into sandbox.contact_email_replies
      (id, send_id, contact_id, replier_contact_id, from_email, from_name, subject, body,
       source, provider_message_id, created_by)
     values ($1, $2, $3, $4, 'ada.reply@example.com', 'Ada Reply', 'Re: Site visit',
             'Thursday works.', 'webhook', 'msg-client-1', 'smoke')`,
    [replyId, sendId, contactId, replierId],
  );

  const shown = await db.query(
    `select r.id, r.contact_id, r.from_email
     from sandbox.contact_email_replies r
     where r.contact_id = $1`,
    [contactId],
  );
  if (shown.rows.length !== 1 || shown.rows[0].id !== replyId) {
    throw new Error("client reply did not attach to original client");
  }

  const upserted = await db.query(
    `select id from sandbox.contacts where lower(email) = 'ada.reply@example.com'`,
  );
  if (upserted.rows.length !== 1) {
    throw new Error("sender was not stored as a CRM client");
  }

  let duplicateBlocked = false;
  try {
    await db.query(
      `insert into sandbox.contact_email_replies
        (id, send_id, contact_id, from_email, source, provider_message_id)
       values ($1, $2, $3, 'ada.reply@example.com', 'webhook', 'msg-client-1')`,
      [id(), sendId, contactId],
    );
  } catch {
    duplicateBlocked = true;
  }
  if (!duplicateBlocked) {
    throw new Error("duplicate provider_message_id should be unique");
  }

  const campaignId = id();
  await db.query(
    `insert into sandbox.campaigns (id, name, status, notes)
     values ($1, 'smoke-client-mail', 'active', '')`,
    [campaignId],
  );
  const commId = id();
  await db.query(
    `insert into sandbox.campaign_communications
      (id, campaign_id, channel, name, subject, body)
     values ($1, $2, 'email', 'blast', 'Hello', 'Body')`,
    [commId, campaignId],
  );
  const campaignReplyTo = buildReplyTo(commId, "sandbox", "neezono.resend.app");
  const campaignParsed = parsePlusAddress(campaignReplyTo);
  if (!campaignParsed || campaignParsed.routeId !== commId) {
    throw new Error("campaign plus-address changed");
  }
  const campaignReplyId = id();
  await db.query(
    `insert into sandbox.campaign_communication_replies
      (id, communication_id, campaign_id, contact_id, from_email, from_name, subject, body, source)
     values ($1, $2, $3, $4, 'pat.client@example.com', 'Pat Client', 'Re: Hello', 'Interested', 'webhook')`,
    [campaignReplyId, commId, campaignId, contactId],
  );
  const campaignShown = await db.query(
    `select id from sandbox.campaign_communication_replies where communication_id = $1`,
    [commId],
  );
  if (campaignShown.rows.length !== 1) {
    throw new Error("campaign reply path insert failed");
  }

  console.log("smoke-client-mail-replies: ok");
} catch (error) {
  console.error(
    "smoke-client-mail-replies: failed:",
    error instanceof Error ? error.message : error,
  );
  process.exitCode = 1;
} finally {
  await db.close();
}
