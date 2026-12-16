import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import { PGlite } from "@electric-sql/pglite";
import pg from "pg";

const databaseUrl = process.env.DATABASE_URL?.trim() ?? "";
const published = (process.env.CURSOR_APP_ID?.trim() ?? "") !== "";
const cache = globalThis as unknown as {
  dbPool?: pg.Pool;
  dbLocal?: Promise<PGlite>;
};

/** Reset on module reload so HMR re-applies newly added migration files. */
let migrationsSyncedForModule = false;

export async function sql<T = Record<string, unknown>>(
  text: string,
  params: unknown[] = [],
): Promise<T[]> {
  if (databaseUrl !== "") {
    cache.dbPool ??= new pg.Pool({ connectionString: databaseUrl, max: 5 });
    return (await cache.dbPool.query(text, params)).rows as T[];
  }
  const building =
    process.env.npm_lifecycle_event === "build" ||
    process.env.NEXT_PHASE === "phase-production-build";
  if (published && !building) {
    throw new Error(
      "DATABASE_URL is not set: declare the database in cursor-app.json and publish again",
    );
  }
  cache.dbLocal ??= startLocal().catch((error: unknown) => {
    cache.dbLocal = undefined;
    migrationsSyncedForModule = false;
    throw error;
  });
  const db = await cache.dbLocal;
  if (!migrationsSyncedForModule) {
    await applyMigrations(db);
    migrationsSyncedForModule = true;
  }
  return (await db.query<T>(text, params)).rows;
}

/**
 * Idempotent migrations can be marked applied while relations/columns are
 * still missing (stale PGlite process / interrupted apply). Re-exec when
 * absent.
 *
 * After 011_drop_campaigns, do not sentinel old campaign_* tables — repairing
 * 007/009/010 would recreate them. Assets remain via 008's public.assets only.
 * Fresh campaigns live in 012_campaigns.sql; stages in 015_campaign_stages.sql;
 * ad hoc communication columns in 016_campaign_ad_hoc_communications.sql;
 * communication replies in 017_campaign_communication_replies.sql;
 * client-mail sends/replies in 018_contact_email_replies.sql.
 */
const MIGRATION_SENTINELS: Record<string, Array<[string, string]>> = {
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
};

const MIGRATION_COLUMN_SENTINELS: Record<
  string,
  Array<[string, string, string]>
> = {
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
};

async function repairMissingRelations(
  db: PGlite,
  migrationsDir: string,
): Promise<void> {
  for (const [file, tables] of Object.entries(MIGRATION_SENTINELS)) {
    let missing = false;
    for (const [schema, name] of tables) {
      const rows = await db.query(
        `select 1 as ok from information_schema.tables
         where table_schema = $1 and table_name = $2`,
        [schema, name],
      );
      if (rows.rows.length === 0) {
        missing = true;
        break;
      }
    }
    if (!missing) continue;
    const migration = await readFile(path.join(migrationsDir, file), "utf8");
    await db.exec(migration);
    await db.query(
      "insert into schema_migrations (name) values ($1) on conflict do nothing",
      [file],
    );
  }

  for (const [file, columns] of Object.entries(MIGRATION_COLUMN_SENTINELS)) {
    let missing = false;
    for (const [schema, table, column] of columns) {
      const rows = await db.query(
        `select 1 as ok from information_schema.columns
         where table_schema = $1 and table_name = $2 and column_name = $3`,
        [schema, table, column],
      );
      if (rows.rows.length === 0) {
        missing = true;
        break;
      }
    }
    if (!missing) continue;
    const migration = await readFile(path.join(migrationsDir, file), "utf8");
    await db.exec(migration);
    await db.query(
      "insert into schema_migrations (name) values ($1) on conflict do nothing",
      [file],
    );
  }
}

async function applyMigrations(db: PGlite): Promise<void> {
  await db.exec(
    "create table if not exists schema_migrations (name text primary key)",
  );
  const done = new Set(
    (
      await db.query<{ name: string }>("select name from schema_migrations")
    ).rows.map((r) => r.name),
  );
  const dir = path.join(process.cwd(), "migrations");
  const files = (await readdir(dir).catch(() => []))
    .filter((f) => f.endsWith(".sql"))
    .sort();
  for (const file of files.filter((f) => !done.has(f))) {
    const migration = await readFile(path.join(dir, file), "utf8");
    await db.transaction(async (tx) => {
      await tx.exec(migration);
      await tx.query("insert into schema_migrations (name) values ($1)", [file]);
    });
  }
  await repairMissingRelations(db, dir);
}

async function startLocal(): Promise<PGlite> {
  const db = new PGlite(process.env.NODE_ENV === "production" ? undefined : ".pglite");
  try {
    await applyMigrations(db);
    migrationsSyncedForModule = true;
    return db;
  } catch (error) {
    await db.close().catch(() => undefined);
    throw error;
  }
}

export function newId(): string {
  return crypto.randomUUID();
}
