/**
 * Smoke ad hoc communication columns + insert against local PGlite.
 * Run: node scripts/smoke-ad-hoc-comms.mjs
 */
import path from "node:path";
import { PGlite } from "@electric-sql/pglite";

const root = process.cwd();
const db = new PGlite(path.join(root, ".pglite"));

function id() {
  return crypto.randomUUID();
}

try {
  const cols = await db.query(
    `select column_name
     from information_schema.columns
     where table_schema = 'live'
       and table_name = 'campaign_communications'
       and column_name in ('intent', 'send_status', 'sent_at', 'send_result')
     order by column_name`,
  );
  const names = cols.rows.map((r) => r.column_name);
  for (const need of ["intent", "send_status", "sent_at", "send_result"]) {
    if (!names.includes(need)) throw new Error(`missing column ${need}`);
  }

  const campaignId = id();
  await db.query(
    `insert into live.campaigns (id, name, status, start_date, end_date, notes)
     values ($1, 'smoke-adhoc', 'active', current_date - 1, current_date + 5, '')`,
    [campaignId],
  );

  const commId = id();
  await db.query(
    `insert into live.campaign_communications
      (id, campaign_id, asset_id, channel, name, subject, body, scheduled_on,
       intent, send_status, send_result, sort_order)
     values ($1, $2, null, 'email', 'Weather note', 'Delay', 'Rain delay', null,
             'ad_hoc', 'blocked_placeholder', 'placeholder audience', 1)`,
    [commId, campaignId],
  );

  const row = await db.query(
    `select intent, send_status, send_result
     from live.campaign_communications where id = $1`,
    [commId],
  );
  if (row.rows[0]?.intent !== "ad_hoc") {
    throw new Error(`intent: ${row.rows[0]?.intent}`);
  }
  if (row.rows[0]?.send_status !== "blocked_placeholder") {
    throw new Error(`send_status: ${row.rows[0]?.send_status}`);
  }

  await db.query(`delete from live.campaigns where id = $1`, [campaignId]);
  console.log("smoke-ad-hoc-comms: ok");
} catch (error) {
  console.error("smoke-ad-hoc-comms: fail", error);
  process.exitCode = 1;
} finally {
  await db.close();
}
