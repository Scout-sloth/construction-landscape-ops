/**
 * Idempotent migrations can be marked applied in schema_migrations while
 * relations are still missing (stale long-lived PGlite, interrupted apply,
 * or concurrent writers). Re-exec the SQL when sentinel tables/columns are
 * absent.
 *
 * After 011_drop_campaigns, do not sentinel old campaign_* tables — repairing
 * 007/009/010 would recreate them. Assets remain via 008's public.assets
 * sentinel only. Fresh campaigns are repaired via 012_campaigns.sql;
 * stages via 015_campaign_stages.sql; ad hoc cols via 016;
 * replies via 017_campaign_communication_replies.sql;
 * client-mail sends/replies via 018_contact_email_replies.sql.
 */
export const MIGRATION_SENTINELS = {
  "008_campaign_assets.sql": [["public", "assets"]],
  "012_campaigns.sql": [
    ["live", "campaigns"],
    ["sandbox", "campaigns"],
    ["live", "campaign_communications"],
    ["sandbox", "campaign_communications"],
    ["live", "campaign_recipient_groups"],
    ["sandbox", "campaign_recipient_groups"],
  ],
  "015_campaign_stages.sql": [
    ["live", "campaign_stages"],
    ["sandbox", "campaign_stages"],
  ],
  "017_campaign_communication_replies.sql": [
    ["live", "campaign_communication_replies"],
    ["sandbox", "campaign_communication_replies"],
  ],
  "018_contact_email_replies.sql": [
    ["live", "contact_email_sends"],
    ["sandbox", "contact_email_sends"],
    ["live", "contact_email_replies"],
    ["sandbox", "contact_email_replies"],
  ],
  "019_audiences.sql": [
    ["live", "audiences"],
    ["sandbox", "audiences"],
    ["live", "audience_members"],
    ["sandbox", "audience_members"],
  ],
};

/** @type {Record<string, Array<[string, string, string]>>} schema, table, column */
export const MIGRATION_COLUMN_SENTINELS = {
  "016_campaign_ad_hoc_communications.sql": [
    ["live", "campaign_communications", "intent"],
    ["sandbox", "campaign_communications", "intent"],
    ["live", "campaign_communications", "send_status"],
    ["sandbox", "campaign_communications", "send_status"],
    ["live", "campaign_communications", "sent_at"],
    ["sandbox", "campaign_communications", "sent_at"],
    ["live", "campaign_communications", "send_result"],
    ["sandbox", "campaign_communications", "send_result"],
  ],
  "019_audiences.sql": [
    ["live", "campaign_recipient_groups", "audience_id"],
    ["sandbox", "campaign_recipient_groups", "audience_id"],
  ],
};

/**
 * @param {{
 *   query: (text: string, params?: unknown[]) => Promise<{ rows: Array<Record<string, unknown>> }>
 *   exec: (text: string) => Promise<unknown>
 *   readMigration: (name: string) => Promise<string>
 *   log?: (msg: string) => void
 * }} db
 */
export async function repairMissingMigrationRelations(db) {
  const log = db.log ?? (() => {});
  for (const [file, tables] of Object.entries(MIGRATION_SENTINELS)) {
    let missing = false;
    for (const [schema, name] of tables) {
      const result = await db.query(
        `select 1 as ok from information_schema.tables
         where table_schema = $1 and table_name = $2`,
        [schema, name],
      );
      if (result.rows.length === 0) {
        missing = true;
        break;
      }
    }
    if (!missing) continue;
    log(`migrate: repairing ${file} (sentinel relation missing)`);
    const sql = await db.readMigration(file);
    await db.exec(sql);
    await db.query(
      "insert into schema_migrations (name) values ($1) on conflict do nothing",
      [file],
    );
  }

  for (const [file, columns] of Object.entries(MIGRATION_COLUMN_SENTINELS)) {
    let missing = false;
    for (const [schema, table, column] of columns) {
      const result = await db.query(
        `select 1 as ok from information_schema.columns
         where table_schema = $1 and table_name = $2 and column_name = $3`,
        [schema, table, column],
      );
      if (result.rows.length === 0) {
        missing = true;
        break;
      }
    }
    if (!missing) continue;
    log(`migrate: repairing ${file} (sentinel column missing)`);
    const sql = await db.readMigration(file);
    await db.exec(sql);
    await db.query(
      "insert into schema_migrations (name) values ($1) on conflict do nothing",
      [file],
    );
  }
}
