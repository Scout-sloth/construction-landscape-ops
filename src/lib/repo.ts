import { sql } from "./db";
import {
  getActiveEnvironment,
  type AppEnvironment,
} from "./environment";
import {
  sharedTables,
  tablesFor,
  type EnvTables,
  type SharedTables,
} from "./tables";

export type { EnvTables, SharedTables };
export { sharedTables, tablesFor };

/**
 * Resolve the active environment, then run the same query builder
 * against that environment's physical tables.
 */
export async function withEnv<T>(
  fn: (tables: EnvTables, environment: AppEnvironment) => Promise<T>,
): Promise<T> {
  const environment = await getActiveEnvironment();
  return fn(tablesFor(environment), environment);
}

/**
 * Env-aware SQL: build a statement from schema-qualified table names
 * for the active environment (or an explicit one).
 */
export async function envSql<T = Record<string, unknown>>(
  build: (
    tables: EnvTables,
    environment: AppEnvironment,
  ) => { text: string; params?: unknown[] },
  environment?: AppEnvironment,
): Promise<T[]> {
  const env = environment ?? (await getActiveEnvironment());
  const { text, params = [] } = build(tablesFor(env), env);
  return sql<T>(text, params);
}

export { sql };
