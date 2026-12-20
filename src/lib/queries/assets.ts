import { sharedTables, sql } from "../repo";
import { ensureSeedData } from "../seed";
import type { Asset } from "../types";

export async function listAssets(assetType?: string) {
  await ensureSeedData();
  const shared = sharedTables();
  const type = assetType?.trim();
  if (type) {
    // Type labels are stored lowercase, but older rows can differ by case.
    // An exact match hides those email assets and leaves Attach disabled.
    return sql<Asset>(
      `select * from ${shared.assets}
       where lower(trim(asset_type)) = lower($1)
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
