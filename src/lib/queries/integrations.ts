import { sharedTables, sql } from "../repo";
import { ensureSeedData } from "../seed";
import type { Integration } from "../types";

export async function listIntegrations() {
  await ensureSeedData();
  const shared = sharedTables();
  return sql<Integration>(
    `select * from ${shared.integrations} order by key`,
  );
}
