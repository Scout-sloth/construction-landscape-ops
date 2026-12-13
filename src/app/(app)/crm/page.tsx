import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";
import { updateContactStage } from "@/actions/contacts";
import { PageHeader } from "@/components/page-header";
import { listContacts, listContactsByStage } from "@/lib/queries/contacts";
import { PIPELINE_STAGES } from "@/lib/types";

export default function CrmPage() {
  return (
    <Suspense fallback={<p className="muted">Loading CRM…</p>}>
      <CrmContent />
    </Suspense>
  );
}

async function CrmContent() {
  await connection();
  const [contacts, grouped] = await Promise.all([
    listContacts(),
    listContactsByStage(),
  ]);

  return (
    <div className="stack">
      <PageHeader
        eyebrow="CRM"
        title="Prospects & clients"
        description="Select an existing contact to view details, or add a new lead."
        actions={
          <Link className="btn" href="/crm/new">
            New client
          </Link>
        }
      />

      <section className="panel animate-rise stagger-1" style={{ padding: "1.25rem" }}>
        <h2 className="h-display" style={{ margin: "0 0 1rem", fontSize: "1.3rem" }}>
          All contacts
        </h2>
        {contacts.length === 0 ? (
          <p className="muted" style={{ margin: 0 }}>
            No contacts yet.{" "}
            <Link href="/crm/new">Create the first client</Link>.
          </p>
        ) : (
          <table className="table">
            <thead>
              <tr>
                <th>Name</th>
                <th>Address</th>
                <th>Status</th>
                <th>Pipeline</th>
                <th>Campaign</th>
              </tr>
            </thead>
            <tbody>
              {contacts.map((contact) => (
                <tr key={contact.id}>
                  <td>
                    <Link href={`/crm/${contact.id}`}>{contact.name}</Link>
                  </td>
                  <td className="muted">{contact.company || "—"}</td>
                  <td>
                    <span className="badge">{contact.status}</span>
                  </td>
                  <td>
                    {PIPELINE_STAGES.find((stage) => stage.id === contact.pipeline_stage)
                      ?.label ?? contact.pipeline_stage}
                  </td>
                  <td className="muted">{contact.campaign_name || "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>

      <section className="animate-rise stagger-2">
        <div className="row space-between wrap" style={{ marginBottom: "0.85rem" }}>
          <h2 className="h-display" style={{ margin: 0, fontSize: "1.3rem" }}>
            Pipeline board
          </h2>
          <p className="muted" style={{ margin: 0 }}>
            Advance stages or open a contact for follow-ups and conversion.
          </p>
        </div>
        <div className="pipeline">
          {PIPELINE_STAGES.map((stage) => (
            <div key={stage.id} className="pipeline-col">
              <div className="row space-between">
                <strong>{stage.label}</strong>
                <span className="badge">{grouped[stage.id].length}</span>
              </div>
              {grouped[stage.id].map((contact) => (
                <div key={contact.id} className="lead-card">
                  <Link href={`/crm/${contact.id}`} style={{ fontWeight: 600 }}>
                    {contact.name}
                  </Link>
                  <p className="muted" style={{ margin: "0.25rem 0 0.55rem", fontSize: "0.88rem" }}>
                    {contact.company || contact.email || "No address"}
                    {contact.campaign_name ? ` · ${contact.campaign_name}` : ""}
                  </p>
                  <form action={updateContactStage} className="row wrap" autoComplete="off">
                    <input type="hidden" name="id" value={contact.id} />
                    <select
                      name="pipeline_stage"
                      defaultValue={contact.pipeline_stage}
                      autoComplete="off"
                      style={{
                        borderRadius: 999,
                        border: "1px solid var(--line)",
                        padding: "0.3rem 0.55rem",
                        background: "white",
                      }}
                    >
                      {PIPELINE_STAGES.map((option) => (
                        <option key={option.id} value={option.id}>
                          {option.label}
                        </option>
                      ))}
                    </select>
                    <button className="btn btn-ghost" type="submit">
                      Move
                    </button>
                  </form>
                </div>
              ))}
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
