"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireViewer } from "@/lib/auth";
import { newId } from "@/lib/db";
import { sharedTables, sql } from "@/lib/repo";

function str(formData: FormData, key: string): string {
  return String(formData.get(key) ?? "").trim();
}

function normalizeAssetType(raw: string): string {
  const value = raw.trim().toLowerCase().replace(/\s+/g, "_");
  return value || "email";
}

function parseMetadata(raw: string): Record<string, unknown> {
  const trimmed = raw.trim();
  if (!trimmed) return {};
  try {
    const parsed = JSON.parse(trimmed) as unknown;
    if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
      return parsed as Record<string, unknown>;
    }
  } catch {
    // Ignore invalid JSON; store empty object.
  }
  return {};
}

export async function createAsset(formData: FormData) {
  const viewer = await requireViewer();
  const shared = sharedTables();
  const id = newId();
  const name = str(formData, "name") || "Untitled asset";
  const customType = str(formData, "custom_type");
  const assetType = customType
    ? normalizeAssetType(customType)
    : normalizeAssetType(str(formData, "asset_type"));

  await sql(
    `insert into ${shared.assets}
      (id, name, asset_type, subject, body, metadata, notes, created_by)
     values ($1, $2, $3, $4, $5, $6::jsonb, $7, $8)`,
    [
      id,
      name,
      assetType,
      str(formData, "subject"),
      str(formData, "body"),
      JSON.stringify(parseMetadata(str(formData, "metadata"))),
      str(formData, "notes"),
      viewer.sub,
    ],
  );

  revalidatePath("/assets");
  redirect(`/assets/${id}`);
}

export async function updateAsset(formData: FormData) {
  await requireViewer();
  const shared = sharedTables();
  const id = str(formData, "id");
  const customType = str(formData, "custom_type");
  const assetType = customType
    ? normalizeAssetType(customType)
    : normalizeAssetType(str(formData, "asset_type"));

  await sql(
    `update ${shared.assets} set
      name = $2,
      asset_type = $3,
      subject = $4,
      body = $5,
      metadata = $6::jsonb,
      notes = $7,
      updated_at = now()
     where id = $1`,
    [
      id,
      str(formData, "name") || "Untitled asset",
      assetType,
      str(formData, "subject"),
      str(formData, "body"),
      JSON.stringify(parseMetadata(str(formData, "metadata"))),
      str(formData, "notes"),
    ],
  );

  revalidatePath("/assets");
  revalidatePath(`/assets/${id}`);
}

export async function deleteAsset(formData: FormData) {
  await requireViewer();
  const shared = sharedTables();
  const id = str(formData, "id");

  await sql(`delete from ${shared.assets} where id = $1`, [id]);

  revalidatePath("/assets");
  redirect("/assets");
}
