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
