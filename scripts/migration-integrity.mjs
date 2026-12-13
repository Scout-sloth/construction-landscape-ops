/**
 * Idempotent migrations can be marked applied in schema_migrations while
 * relations are still missing (stale long-lived PGlite, interrupted apply,
 * or concurrent writers). Re-exec the SQL when sentinel tables are absent.
 */
export const MIGRATION_SENTINELS = {
  "007_campaign_lifecycle.sql": [
    ["public", "campaign_templates"],
    ["live", "campaign_responses"],
    ["sandbox", "campaign_responses"],
  ],
  "008_campaign_assets.sql": [
    ["public", "assets"],
    ["live", "campaign_assets"],
    ["sandbox", "campaign_assets"],
  ],
  "009_campaign_stages.sql": [
    ["live", "campaign_stages"],
    ["sandbox", "campaign_stages"],
  ],
  "010_campaign_outreaches.sql": [
    ["live", "campaign_outreaches"],
    ["sandbox", "campaign_outreaches"],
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
}
