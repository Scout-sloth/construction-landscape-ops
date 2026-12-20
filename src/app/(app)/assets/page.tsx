import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";
import { PageHeader } from "@/components/page-header";
import { listAssets } from "@/lib/queries/assets";
import { listAudiences } from "@/lib/queries/audiences";
import {
  ASSET_TYPE_OPTIONS,
  formatAssetType,
  formatAudienceIntegrationStatus,
  formatAudienceSourceKind,
} from "@/lib/types";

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
  const [assets, audiences] = await Promise.all([
    listAssets(selectedType || undefined),
    listAudiences(),
  ]);

  return (
    <div className="stack">
      <PageHeader
        eyebrow="Assets"
        title="Asset library"
        description="Reusable content library plus saved audiences for campaign recipient groups."
        actions={
          <div className="row wrap" style={{ gap: "0.5rem" }}>
            <Link className="btn btn-secondary" href="/assets/audiences/new">
              New audience
            </Link>
            <Link className="btn" href="/assets/new">
              New asset
            </Link>
          </div>
        }
      />

      <section className="panel animate-rise stagger-1" style={{ padding: "1.25rem" }}>
        <div className="row space-between wrap" style={{ marginBottom: "1rem", gap: "0.75rem" }}>
          <div>
            <h2 className="h-display" style={{ margin: 0, fontSize: "1.3rem" }}>
              Audiences
            </h2>
            <p className="muted" style={{ margin: "0.35rem 0 0" }}>
              Saved recipient groups — attach them on a campaign&apos;s Audience stage.
            </p>
          </div>
          <Link className="btn btn-secondary" href="/assets/audiences/new">
            Create audience
          </Link>
        </div>
        {audiences.length === 0 ? (
          <p className="muted" style={{ margin: 0 }}>
            No audiences yet.{" "}
            <Link href="/assets/audiences/new">Create one from CRM, Excel, or a stub integration</Link>.
          </p>
        ) : (
          <table className="table">
            <thead>
              <tr>
                <th>Name</th>
                <th>Source</th>
                <th>Members</th>
                <th>Status</th>
                <th>Updated</th>
              </tr>
            </thead>
            <tbody>
              {audiences.map((audience) => (
                <tr key={audience.id}>
                  <td>
                    <Link href={`/assets/audiences/${audience.id}`}>{audience.name}</Link>
                  </td>
                  <td>
                    <span className="badge">{formatAudienceSourceKind(audience.source_kind)}</span>
                  </td>
                  <td className="muted">{audience.member_count ?? 0}</td>
                  <td>
                    {audience.source_kind === "integration" ? (
                      <span className="badge badge-warn">
                        {formatAudienceIntegrationStatus(audience.integration_status) ||
                          "Stub"}
                      </span>
                    ) : (
                      <span className="badge">Ready</span>
                    )}
                  </td>
                  <td className="muted" style={{ fontSize: "0.88rem", whiteSpace: "nowrap" }}>
                    {new Date(audience.updated_at).toLocaleString("en-US", {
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

      <section className="panel animate-rise stagger-2" style={{ padding: "1.1rem 1.25rem" }}>
        <div className="row wrap" style={{ gap: "0.5rem", alignItems: "center" }}>
          <span className="muted" style={{ fontSize: "0.88rem", marginRight: "0.25rem" }}>
            Asset filter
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
