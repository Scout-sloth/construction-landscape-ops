import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import pg from "pg";
import { repairMissingMigrationRelations } from "./migration-integrity.mjs";

const root = process.cwd();
const migrationsDir = path.join(root, "migrations");
const url = process.env.DATABASE_URL?.trim() ?? "";
const files = (await readdir(migrationsDir).catch(() => []))
  .filter((f) => f.endsWith(".sql"))
  .sort();

if (files.length === 0) {
  console.log("migrate: nothing to do");
  process.exit(0);
}

async function readMigration(name) {
  return readFile(path.join(migrationsDir, name), "utf8");
}

if (url !== "") {
  const client = new pg.Client({
    connectionString: process.env.DATABASE_URL_UNPOOLED?.trim() || url,
  });
  await client.connect();
  try {
    await client.query("set lock_timeout = '60s'");
    await client.query("select pg_advisory_lock(7272741)");
    await client.query(
      "create table if not exists schema_migrations (name text primary key, applied_at timestamptz not null default now())",
    );
    const done = new Set(
      (await client.query("select name from schema_migrations")).rows.map(
        (r) => r.name,
      ),
    );
    for (const file of files.filter((f) => !done.has(f))) {
      await client.query("begin");
      try {
        await client.query(await readMigration(file));
        await client.query("insert into schema_migrations (name) values ($1)", [
          file,
        ]);
        await client.query("commit");
        console.log(`migrate: applied ${file}`);
      } catch (error) {
        await client.query("rollback");
        throw error;
      }
    }
    await repairMissingMigrationRelations({
      query: (text, params = []) => client.query(text, params),
      exec: (text) => client.query(text),
      readMigration,
      log: console.log,
    });
    console.log("migrate: postgres up to date");
  } finally {
    await client.end();
  }
} else {
  // Local Next.js uses on-disk PGlite (see src/lib/db.ts).
  const { PGlite } = await import("@electric-sql/pglite");
  const db = new PGlite(path.join(root, ".pglite"));
  try {
    await db.exec(
      "create table if not exists schema_migrations (name text primary key)",
    );
    const done = new Set(
      (await db.query("select name from schema_migrations")).rows.map(
        (r) => r.name,
      ),
    );
    for (const file of files.filter((f) => !done.has(f))) {
      const migration = await readMigration(file);
      await db.transaction(async (tx) => {
        await tx.exec(migration);
        await tx.query("insert into schema_migrations (name) values ($1)", [
          file,
        ]);
      });
      console.log(`migrate: applied ${file}`);
    }
    await repairMissingMigrationRelations({
      query: (text, params = []) => db.query(text, params),
      exec: (text) => db.exec(text),
      readMigration,
      log: console.log,
    });
    console.log("migrate: pglite up to date");
  } finally {
    await db.close();
  }
}
