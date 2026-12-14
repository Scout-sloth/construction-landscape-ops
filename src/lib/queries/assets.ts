import { sharedTables, sql } from "../repo";
import { ensureSeedData } from "../seed";
import type { Asset } from "../types";

export async function listAssets(assetType?: string) {
  await ensureSeedData();
  const shared = sharedTables();
  const type = assetType?.trim();
  if (type) {
    return sql<Asset>(
      `select * from ${shared.assets}
       where asset_type = $1
       order by updated_at desc, name asc`,
      [type],
    );
  }
  return sql<Asset>(
    `select * from ${shared.assets}
     order by updated_at desc, name asc`,
  );
}

export async function getAsset(id: string) {
  await ensureSeedData();
  const shared = sharedTables();
  const rows = await sql<Asset>(
    `select * from ${shared.assets} where id = $1`,
    [id],
  );
  return rows[0] ?? null;
}
