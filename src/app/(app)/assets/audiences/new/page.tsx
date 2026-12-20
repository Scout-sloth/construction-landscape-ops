import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";
import {
  createAudienceFromCrm,
  createAudienceFromExcel,
  createAudienceFromIntegration,
} from "@/actions/audiences";
import { PageHeader } from "@/components/page-header";
import { listContacts } from "@/lib/queries/contacts";
import { listIntegrations } from "@/lib/queries/integrations";

export default function NewAudiencePage({
  searchParams,
}: {
  searchParams: Promise<{ via?: string }>;
}) {
  return (
    <Suspense fallback={<p className="muted">Loading audience form…</p>}>
      <NewAudienceContent searchParams={searchParams} />
    </Suspense>
  );
}

async function NewAudienceContent({
  searchParams,
}: {
  searchParams: Promise<{ via?: string }>;
}) {
  await connection();
  const { via } = await searchParams;
  const mode = via?.trim() || "crm";
  const [contacts, integrations] = await Promise.all([
    listContacts(),
    listIntegrations(),
  ]);
  const stubIntegrations = integrations.filter((item) => item.key !== "email");

  return (
    <div className="stack">
      <PageHeader
        eyebrow="Assets · Audiences · New"
        title="Create audience"
        description="Build a reusable recipient group from CRM clients, a spreadsheet, or an external integration stub."
        actions={
          <Link className="btn btn-secondary" href="/assets">
            Back to assets
          </Link>
        }
      />

      <section className="panel animate-rise" style={{ padding: "1.1rem 1.25rem" }}>
        <div className="row wrap" style={{ gap: "0.5rem" }}>
          <Link
            className={`btn btn-ghost${mode === "crm" ? " active" : ""}`}
            href="/assets/audiences/new?via=crm"
            style={{
              padding: "0.35rem 0.75rem",
              fontSize: "0.88rem",
              background: mode === "crm" ? "rgba(22,53,40,0.08)" : undefined,
            }}
          >
            CRM selection
          </Link>
          <Link
            className={`btn btn-ghost${mode === "excel" ? " active" : ""}`}
            href="/assets/audiences/new?via=excel"
            style={{
              padding: "0.35rem 0.75rem",
              fontSize: "0.88rem",
              background: mode === "excel" ? "rgba(22,53,40,0.08)" : undefined,
            }}
          >
            Excel upload
          </Link>
          <Link
            className={`btn btn-ghost${mode === "integration" ? " active" : ""}`}
            href="/assets/audiences/new?via=integration"
            style={{
              padding: "0.35rem 0.75rem",
              fontSize: "0.88rem",
              background:
                mode === "integration" ? "rgba(22,53,40,0.08)" : undefined,
            }}
          >
            External integration
          </Link>
        </div>
      </section>

      {mode === "crm" ? (
        <section className="panel animate-rise stagger-1" style={{ padding: "1.25rem" }}>
          <h2 className="h-display" style={{ margin: "0 0 0.5rem", fontSize: "1.25rem" }}>
            Select CRM clients
          </h2>
          <p className="muted" style={{ margin: "0 0 1rem" }}>
            Members are stored from the current environment&apos;s client records. Emails come
            from each client&apos;s CRM email field.
          </p>
          {contacts.length === 0 ? (
            <p className="muted" style={{ margin: 0 }}>
              No clients yet.{" "}
              <Link href="/crm/new">Add clients in CRM</Link> first.
            </p>
          ) : (
            <form action={createAudienceFromCrm} className="stack" autoComplete="off">
              <div className="form-grid">
                <div className="field">
                  <label htmlFor="crm_name">Audience name</label>
                  <input id="crm_name" name="name" required placeholder="Active clients" />
                </div>
                <div className="field" style={{ gridColumn: "1 / -1" }}>
                  <label htmlFor="crm_description">Description</label>
                  <textarea
                    id="crm_description"
                    name="description"
                    rows={2}
                    placeholder="Optional notes"
                  />
                </div>
              </div>
              <div
                className="stack"
                style={{
                  maxHeight: 320,
                  overflow: "auto",
                  border: "1px solid var(--line)",
                  borderRadius: 12,
                  padding: "0.75rem",
                }}
              >
                {contacts.map((contact) => (
                  <label
                    key={contact.id}
                    className="row"
                    style={{ gap: "0.6rem", alignItems: "flex-start", cursor: "pointer" }}
                  >
                    <input type="checkbox" name="contact_id" value={contact.id} />
                    <span>
                      <strong>{contact.name}</strong>
                      {contact.company ? ` · ${contact.company}` : ""}
                      <br />
                      <span className="muted" style={{ fontSize: "0.88rem" }}>
                        {contact.email || "No email on record"}
                      </span>
                    </span>
                  </label>
                ))}
              </div>
              <span />
              <div>
                <button className="btn" type="submit">
                  Save audience
                </button>
              </div>
            </form>
          )}
        </section>
      ) : null}

      {mode === "excel" ? (
        <section className="panel animate-rise stagger-1" style={{ padding: "1.25rem" }}>
          <h2 className="h-display" style={{ margin: "0 0 0.5rem", fontSize: "1.25rem" }}>
            Upload Excel or CSV
          </h2>
          <p className="muted" style={{ margin: "0 0 1rem", maxWidth: 720 }}>
            Include a column headed <strong>Email</strong> (or addresses in the first row).
            Optional <strong>Name</strong> column. Rows are matched to CRM clients by email when
            possible.
          </p>
          <form
            action={createAudienceFromExcel}
            className="stack"
            autoComplete="off"
            encType="multipart/form-data"
          >
            <div className="form-grid">
              <div className="field">
                <label htmlFor="excel_name">Audience name</label>
                <input id="excel_name" name="name" required placeholder="Imported list" />
              </div>
              <div className="field" style={{ gridColumn: "1 / -1" }}>
                <label htmlFor="excel_description">Description</label>
                <textarea id="excel_description" name="description" rows={2} />
              </div>
              <div className="field" style={{ gridColumn: "1 / -1" }}>
                <label htmlFor="file">Spreadsheet (.xlsx, .xls, .csv)</label>
                <input id="file" name="file" type="file" accept=".xlsx,.xls,.csv" required />
              </div>
            </div>
            <div>
              <button className="btn" type="submit">
                Upload and save audience
              </button>
            </div>
          </form>
        </section>
      ) : null}

      {mode === "integration" ? (
        <section className="panel animate-rise stagger-1" style={{ padding: "1.25rem" }}>
          <h2 className="h-display" style={{ margin: "0 0 0.5rem", fontSize: "1.25rem" }}>
            External integration stub
          </h2>
          <p className="muted" style={{ margin: "0 0 1rem", maxWidth: 720 }}>
            Defines an audience tied to a connector that is not live yet. No contacts are
            imported — the saved audience shows a stub / not-connected status until a real sync
            ships. Live Resend email is separate; do not use it as an audience source here.
          </p>
          <form action={createAudienceFromIntegration} className="stack" autoComplete="off">
            <div className="form-grid">
              <div className="field">
                <label htmlFor="int_name">Audience name</label>
                <input id="int_name" name="name" required placeholder="SharePoint prospects" />
              </div>
              <div className="field">
                <label htmlFor="integration_key">Integration</label>
                <select id="integration_key" name="integration_key" required defaultValue="">
                  <option value="" disabled>
                    Select stub connector
                  </option>
                  {stubIntegrations.map((item) => (
                    <option key={item.id} value={item.key}>
                      {item.name} ({item.status})
                    </option>
                  ))}
                </select>
              </div>
              <div className="field" style={{ gridColumn: "1 / -1" }}>
                <label htmlFor="int_description">Description</label>
                <textarea id="int_description" name="description" rows={2} />
              </div>
            </div>
            <p className="badge badge-warn" style={{ alignSelf: "flex-start" }}>
              Stub — not connected. No live import.
            </p>
            <div>
              <button className="btn btn-secondary" type="submit">
                Save stub audience
              </button>
            </div>
          </form>
        </section>
      ) : null}
    </div>
  );
}