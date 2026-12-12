import { sql } from "../db";
import { ensureSeedData } from "../seed";
import type { Integration } from "../types";

export async function listIntegrations() {
  await ensureSeedData();
  return sql<Integration>(
    `select * from integrations order by key`,
  );
}
