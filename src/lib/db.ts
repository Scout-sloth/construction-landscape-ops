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
    await ensurePostgresMigrations(cache.dbPool);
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
  "019_audiences.sql": [
    ["live", "audiences"],
    ["sandbox", "audiences"],
    ["live", "audience_members"],
    ["sandbox", "audience_members"],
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
  "019_audiences.sql": [
    ["live", "campaign_recipient_groups", "audience_id"],
    ["sandbox", "campaign_recipient_groups", "audience_id"],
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

async function repairMissingPostgresRelations(
  client: pg.PoolClient,
  migrationsDir: string,
): Promise<void> {
  for (const [file, tables] of Object.entries(MIGRATION_SENTINELS)) {
    let missing = false;
    for (const [schema, name] of tables) {
      // pg_class lists tables even when the current role has no grant.
      // information_schema.tables would hide an unreadable table and then
      // a CREATE would fail with "already exists", taking down every query.
      const rows = await client.query(
        `select 1 as ok
         from pg_class c
         join pg_namespace n on n.oid = c.relnamespace
         where n.nspname = $1 and c.relname = $2 and c.relkind = 'r'`,
        [schema, name],
      );
      if (rows.rows.length === 0) {
        missing = true;
        break;
      }
    }
    if (!missing) continue;
    const migration = await readFile(path.join(migrationsDir, file), "utf8");
    await client.query(migration);
    await client.query(
      "insert into schema_migrations (name) values ($1) on conflict do nothing",
      [file],
    );
  }

  for (const [file, columns] of Object.entries(MIGRATION_COLUMN_SENTINELS)) {
    let missing = false;
    for (const [schema, table, column] of columns) {
      const rows = await client.query(
        `select 1 as ok
         from pg_attribute a
         join pg_class c on c.oid = a.attrelid
         join pg_namespace n on n.oid = c.relnamespace
         where n.nspname = $1 and c.relname = $2 and a.attname = $3
           and a.attnum > 0 and not a.attisdropped`,
        [schema, table, column],
      );
      if (rows.rows.length === 0) {
        missing = true;
        break;
      }
    }
    if (!missing) continue;
    const migration = await readFile(path.join(migrationsDir, file), "utf8");
    await client.query(migration);
    await client.query(
      "insert into schema_migrations (name) values ($1) on conflict do nothing",
      [file],
    );
  }
}

/**
 * Production uses Postgres through DATABASE_URL and does not run the PGlite
 * migrator. Apply pending files and repair missing sentinel tables on the
 * same connection the app queries, so a client page cannot 500 just because
 * a new table was created on a different role or URL.
 */
async function ensurePostgresMigrations(pool: pg.Pool): Promise<void> {
  if (migrationsSyncedForModule) return;
  const client = await pool.connect();
  try {
    await client.query("select pg_advisory_lock(7272741)");
    await client.query(
      "create table if not exists schema_migrations (name text primary key, applied_at timestamptz not null default now())",
    );
    const done = new Set(
      (await client.query<{ name: string }>("select name from schema_migrations"))
        .rows.map((row) => row.name),
    );
    const dir = path.join(process.cwd(), "migrations");
    const files = (await readdir(dir).catch(() => []))
      .filter((file) => file.endsWith(".sql"))
      .sort();
    for (const file of files.filter((name) => !done.has(name))) {
      const migration = await readFile(path.join(dir, file), "utf8");
      await client.query("begin");
      try {
        await client.query(migration);
        await client.query("insert into schema_migrations (name) values ($1)", [
          file,
        ]);
        await client.query("commit");
      } catch (error) {
        await client.query("rollback");
        throw error;
      }
    }
    await repairMissingPostgresRelations(client, dir);
    migrationsSyncedForModule = true;
  } catch (error) {
    migrationsSyncedForModule = false;
    const message = error instanceof Error ? error.message : "migration_failed";
    console.error("[db] postgres migration check failed:", message);
  } finally {
    await client.query("select pg_advisory_unlock(7272741)").catch(() => undefined);
    client.release();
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
