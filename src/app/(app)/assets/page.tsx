import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";
import { PageHeader } from "@/components/page-header";
import { listAssets } from "@/lib/queries/assets";
import { ASSET_TYPE_OPTIONS, formatAssetType } from "@/lib/types";

export default function AssetsPage({
  searchParams,
}: {
  searchParams: Promise<{ type?: string }>;
}) {
  return (
    <Suspense fallback={<p className="muted">Loading assets…</p>}>
      <AssetsContent searchParams={searchParams} />
    </Suspense>
  );
}

async function AssetsContent({
  searchParams,
}: {
  searchParams: Promise<{ type?: string }>;
}) {
  await connection();
  const { type } = await searchParams;
  const selectedType = type?.trim() || "";
  const assets = await listAssets(selectedType || undefined);

  return (
    <div className="stack">
      <PageHeader
        eyebrow="Assets"
        title="Campaign asset library"
        description="Reusable email templates, SMS messages, flyers, and custom types. Campaigns add these as scheduled channel messages."
        actions={
          <Link className="btn" href="/assets/new">
            New asset
          </Link>
        }
      />

      <section className="panel animate-rise" style={{ padding: "1.1rem 1.25rem" }}>
        <div className="row wrap" style={{ gap: "0.5rem", alignItems: "center" }}>
          <span className="muted" style={{ fontSize: "0.88rem", marginRight: "0.25rem" }}>
            Filter
          </span>
          <Link
            className={`btn btn-ghost${selectedType === "" ? " active" : ""}`}
            href="/assets"
            style={{
              padding: "0.35rem 0.75rem",
              fontSize: "0.88rem",
              background: selectedType === "" ? "rgba(22,53,40,0.08)" : undefined,
            }}
          >
            All
          </Link>
          {ASSET_TYPE_OPTIONS.map((option) => (
            <Link
              key={option.id}
              className="btn btn-ghost"
              href={`/assets?type=${encodeURIComponent(option.id)}`}
              style={{
                padding: "0.35rem 0.75rem",
                fontSize: "0.88rem",
                background:
                  selectedType === option.id ? "rgba(22,53,40,0.08)" : undefined,
              }}
            >
              {option.label}
            </Link>
          ))}
        </div>
      </section>

      <section className="panel animate-rise stagger-1" style={{ padding: "1.25rem" }}>
        <h2 className="h-display" style={{ margin: "0 0 1rem", fontSize: "1.3rem" }}>
          {selectedType ? `${formatAssetType(selectedType)} assets` : "All assets"}
        </h2>
        {assets.length === 0 ? (
          <p className="muted" style={{ margin: 0 }}>
            No assets yet.{" "}
            <Link href="/assets/new">Create the first one</Link>.
          </p>
        ) : (
          <table className="table">
            <thead>
              <tr>
                <th>Name</th>
                <th>Type</th>
                <th>Preview</th>
                <th>Updated</th>
              </tr>
            </thead>
            <tbody>
              {assets.map((asset) => (
                <tr key={asset.id}>
                  <td>
                    <Link href={`/assets/${asset.id}`}>{asset.name}</Link>
                  </td>
                  <td>
                    <span className="badge">{formatAssetType(asset.asset_type)}</span>
                  </td>
                  <td className="muted" style={{ fontSize: "0.88rem", maxWidth: 360 }}>
                    {asset.subject
                      ? asset.subject
                      : asset.body
                        ? asset.body.slice(0, 80) + (asset.body.length > 80 ? "…" : "")
                        : "—"}
                  </td>
                  <td className="muted" style={{ fontSize: "0.88rem", whiteSpace: "nowrap" }}>
                    {new Date(asset.updated_at).toLocaleString("en-US", {
                      timeZone: "America/Los_Angeles",
                      month: "short",
                      day: "numeric",
                      year: "numeric",
                    })}{" "}
                    PT
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>
    </div>
  );
}
