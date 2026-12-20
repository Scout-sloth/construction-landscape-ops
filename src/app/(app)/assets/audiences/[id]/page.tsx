import Link from "next/link";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { deleteAudience } from "@/actions/audiences";
import { ConfirmSubmitButton } from "@/components/confirm-submit-button";
import { PageHeader } from "@/components/page-header";
import {
  getAudience,
  listAudienceMembers,
} from "@/lib/queries/audiences";
import {
  formatAudienceIntegrationStatus,
  formatAudienceSourceKind,
  parseAudienceMeta,
} from "@/lib/types";

export default function AudienceDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  return (
    <Suspense fallback={<p className="muted">Loading audience…</p>}>
      <AudienceDetailContent params={params} />
    </Suspense>
  );
}

async function AudienceDetailContent({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  await connection();
  const audience = await getAudience(id);
  if (!audience) notFound();
  const members =
    audience.source_kind === "integration" ? [] : await listAudienceMembers(id);
  const meta = parseAudienceMeta(audience.source_meta);
  const integrationLabel = formatAudienceIntegrationStatus(
    audience.integration_status,
  );

  return (
    <div className="stack">
      <PageHeader
        eyebrow="Assets · Audiences"
        title={audience.name}
        description={audience.description || "Saved recipient group for campaigns."}
        actions={
          <Link className="btn btn-secondary" href="/assets">
            Back to assets
          </Link>
        }
      />

      <section className="panel animate-rise" style={{ padding: "1.25rem" }}>
        <AudienceSummary
          sourceKind={audience.source_kind}
          integrationKey={audience.integration_key}
          integrationLabel={integrationLabel}
          memberCount={members.length}
          meta={meta}
        />
      </section>

      {audience.source_kind === "integration" ? (
        <section className="panel animate-rise stagger-1" style={{ padding: "1.25rem" }}>
          <h2 className="h-display" style={{ margin: "0 0 0.5rem", fontSize: "1.2rem" }}>
            Connector status
          </h2>
          <p className="muted" style={{ margin: 0 }}>
            This audience is defined from an external integration that is not connected in
            MVP1. Attaching it to a campaign will not resolve deliverable emails until a live
            sync exists.
          </p>
        </section>
      ) : (
        <section className="panel animate-rise stagger-1" style={{ padding: "1.25rem" }}>
          <h2 className="h-display" style={{ margin: "0 0 1rem", fontSize: "1.2rem" }}>
            Members ({members.length})
          </h2>
          {members.length === 0 ? (
            <p className="muted" style={{ margin: 0 }}>
              No members on this audience.
            </p>
          ) : (
            <table className="table">
              <thead>
                <tr>
                  <th>Name</th>
                  <th>Email</th>
                  <th>CRM link</th>
                </tr>
              </thead>
              <tbody>
                {members.map((member) => (
                  <tr key={member.id}>
                    <td>{member.display_name || member.contact_name || "—"}</td>
                    <td className="muted">{member.email || "—"}</td>
                    <td>
                      {member.contact_id ? (
                        <Link href={`/crm/${member.contact_id}`}>View client</Link>
                      ) : (
                        <span className="muted">Upload only</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </section>
      )}

      <section className="panel animate-rise stagger-2" style={{ padding: "1.25rem" }}>
        <form action={deleteAudience} autoComplete="off">
          <input type="hidden" name="id" value={audience.id} />
          <ConfirmSubmitButton
            label="Delete audience"
            confirmMessage={`Delete audience “${audience.name}”? Campaign links will be cleared.`}
            className="btn btn-ghost"
          />
        </form>
      </section>
    </div>
  );
}

function AudienceSummary({
  sourceKind,
  integrationKey,
  integrationLabel,
  memberCount,
  meta,
}: {
  sourceKind: string;
  integrationKey: string | null;
  integrationLabel: string;
  memberCount: number;
  meta: Record<string, unknown>;
}) {
  const filename =
    typeof meta.filename === "string" ? meta.filename : null;
  return (
    <dl className="detail-grid" style={{ margin: 0 }}>
      <div>
        <dt className="muted">Source</dt>
        <dd style={{ margin: 0 }}>{formatAudienceSourceKind(sourceKind)}</dd>
      </div>
      <div>
        <dt className="muted">Members</dt>
        <dd style={{ margin: 0 }}>{memberCount}</dd>
      </div>
      {integrationKey ? (
        <div>
          <dt className="muted">Integration</dt>
          <dd style={{ margin: 0 }}>
            {integrationKey}
            {integrationLabel ? (
              <>
                {" "}
                <span className="badge badge-warn">{integrationLabel}</span>
              </>
            ) : null}
          </dd>
        </div>
      ) : null}
      {filename ? (
        <div>
          <dt className="muted">Uploaded file</dt>
          <dd style={{ margin: 0 }}>{filename}</dd>
        </div>
      ) : null}
    </dl>
  );
}