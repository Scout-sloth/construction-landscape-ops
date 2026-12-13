import Link from "next/link";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { deleteAsset, updateAsset } from "@/actions/assets";
import { ConfirmSubmitButton } from "@/components/confirm-submit-button";
import { PageHeader } from "@/components/page-header";
import { getAsset } from "@/lib/queries/assets";
import {
  ASSET_TYPE_OPTIONS,
  formatAssetType,
  parseAssetMetadata,
} from "@/lib/types";

export default async function AssetDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  return (
    <Suspense fallback={<p className="muted">Loading asset…</p>}>
      <AssetDetail id={id} />
    </Suspense>
  );
}

async function AssetDetail({ id }: { id: string }) {
  await connection();
  const asset = await getAsset(id);
  if (!asset) notFound();

  const knownIds = new Set(ASSET_TYPE_OPTIONS.map((option) => option.id));
  const isCustom = !knownIds.has(asset.asset_type);
  const metadata = parseAssetMetadata(asset.metadata);
  const metadataJson =
    Object.keys(metadata).length > 0 ? JSON.stringify(metadata, null, 2) : "";

  return (
    <div className="stack">
      <PageHeader
        eyebrow={`Assets · ${formatAssetType(asset.asset_type)}`}
        title={asset.name}
        description="Edit this asset. Campaigns that already added it keep their scheduled outreach copy until you edit that outreach."
        actions={
          <Link className="btn btn-secondary" href="/assets">
            All assets
          </Link>
        }
      />

      <section className="panel animate-rise" style={{ padding: "1.25rem" }}>
        <h2 className="h-display" style={{ margin: "0 0 1rem", fontSize: "1.3rem" }}>
          Edit asset
        </h2>
        <form action={updateAsset} className="stack" autoComplete="off">
          <input type="hidden" name="id" value={asset.id} />
          <div className="form-grid">
            <div className="field" style={{ gridColumn: "1 / -1" }}>
              <label htmlFor="name">Name</label>
              <input
                id="name"
                name="name"
                required
                defaultValue={asset.name}
                autoComplete="off"
              />
            </div>
            <div className="field">
              <label htmlFor="asset_type">Type</label>
              <select
                id="asset_type"
                name="asset_type"
                defaultValue={isCustom ? "email" : asset.asset_type}
                autoComplete="off"
              >
                {ASSET_TYPE_OPTIONS.map((option) => (
                  <option key={option.id} value={option.id}>
                    {option.label}
                  </option>
                ))}
              </select>
            </div>
            <div className="field">
              <label htmlFor="custom_type">Or custom type</label>
              <input
                id="custom_type"
                name="custom_type"
                defaultValue={isCustom ? asset.asset_type : ""}
                placeholder="e.g. door_hanger"
                autoComplete="off"
              />
            </div>
            <div className="field" style={{ gridColumn: "1 / -1" }}>
              <label htmlFor="subject">Subject (email)</label>
              <input
                id="subject"
                name="subject"
                defaultValue={asset.subject}
                autoComplete="off"
              />
            </div>
            <div className="field" style={{ gridColumn: "1 / -1" }}>
              <label htmlFor="body">Body</label>
              <textarea
                id="body"
                name="body"
                rows={6}
                defaultValue={asset.body}
                autoComplete="off"
              />
            </div>
            <div className="field" style={{ gridColumn: "1 / -1" }}>
              <label htmlFor="notes">Notes</label>
              <textarea
                id="notes"
                name="notes"
                rows={2}
                defaultValue={asset.notes}
                autoComplete="off"
              />
            </div>
            <div className="field" style={{ gridColumn: "1 / -1" }}>
              <label htmlFor="metadata">Extra metadata (JSON, optional)</label>
              <textarea
                id="metadata"
                name="metadata"
                rows={3}
                defaultValue={metadataJson}
                autoComplete="off"
              />
            </div>
          </div>
          <div>
            <button className="btn" type="submit">
              Save changes
            </button>
          </div>
        </form>
      </section>

      <section className="panel animate-rise stagger-1" style={{ padding: "1.25rem" }}>
        <h2 className="h-display" style={{ margin: "0 0 0.5rem", fontSize: "1.2rem" }}>
          Delete
        </h2>
        <p className="muted" style={{ marginTop: 0 }}>
          Removes the asset and any campaign links to it.
        </p>
        <form action={deleteAsset} autoComplete="off">
          <input type="hidden" name="id" value={asset.id} />
          <ConfirmSubmitButton
            label="Delete asset"
            confirmMessage={`Delete “${asset.name}”? This cannot be undone.`}
            className="btn btn-secondary"
          />
        </form>
      </section>
    </div>
  );
}
