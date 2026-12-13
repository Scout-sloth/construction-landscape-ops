import Link from "next/link";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import {
  convertContactToProject,
  createFollowUp,
  createInteraction,
  updateContact,
} from "@/actions/contacts";
import { PageHeader } from "@/components/page-header";
import { listCampaigns } from "@/lib/queries/campaigns";
import {
  getContact,
  listFollowUpsForContact,
  listInteractionsForContact,
} from "@/lib/queries/contacts";
import { listTemplates } from "@/lib/queries/projects";
import { formatDate, formatDateTime, localDateTimeInputValue } from "@/lib/format";
import { INTERACTION_TYPES, PIPELINE_STAGES } from "@/lib/types";

export default async function ContactPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  return (
    <Suspense fallback={<p className="muted">Loading contact…</p>}>
      <ContactDetail id={id} />
    </Suspense>
  );
}

async function ContactDetail({ id }: { id: string }) {
  await connection();
  const [contact, followUps, interactions, campaigns, templates] =
    await Promise.all([
      getContact(id),
      listFollowUpsForContact(id),
      listInteractionsForContact(id),
      listCampaigns(),
      listTemplates(),
    ]);
  if (!contact) notFound();
  const defaultOccurredAt = localDateTimeInputValue();

  return (
    <div className="stack">
      <PageHeader
        eyebrow="CRM · Contact"
        title={contact.name}
        description={`${contact.company || "No address"} · ${contact.status} · ${contact.pipeline_stage}`}
        actions={
          <Link className="btn btn-secondary" href="/crm">
            Back to pipeline
          </Link>
        }
      />

      <section
        style={{ display: "grid", gridTemplateColumns: "1.1fr 0.9fr", gap: "1rem" }}
      >
        <div className="panel animate-rise" style={{ padding: "1.25rem" }}>
          <h2 className="h-display" style={{ margin: "0 0 1rem", fontSize: "1.25rem" }}>
            Record
          </h2>
          <form action={updateContact} className="stack" autoComplete="off">
            <input type="hidden" name="id" value={contact.id} />
            <div className="form-grid">
              <div className="field">
                <label htmlFor="name">Name</label>
                <input id="name" name="name" defaultValue={contact.name} required autoComplete="off" />
              </div>
              <div className="field">
                <label htmlFor="company">Address</label>
                <input id="company" name="company" defaultValue={contact.company} autoComplete="off" />
              </div>
              <div className="field">
                <label htmlFor="email">Email</label>
                <input id="email" name="email" type="email" defaultValue={contact.email} autoComplete="off" />
              </div>
              <div className="field">
                <label htmlFor="phone">Phone</label>
                <input id="phone" name="phone" defaultValue={contact.phone} autoComplete="off" />
              </div>
              <div className="field">
                <label htmlFor="status">Status</label>
                <select id="status" name="status" defaultValue={contact.status} autoComplete="off">
                  <option value="prospect">Prospect</option>
                  <option value="client">Client</option>
                  <option value="inactive">Inactive</option>
                </select>
              </div>
              <div className="field">
                <label htmlFor="pipeline_stage">Pipeline</label>
                <select
                  id="pipeline_stage"
                  name="pipeline_stage"
                  defaultValue={contact.pipeline_stage}
                  autoComplete="off"
                >
                  {PIPELINE_STAGES.map((stage) => (
                    <option key={stage.id} value={stage.id}>
                      {stage.label}
                    </option>
                  ))}
                </select>
              </div>
              <div className="field" style={{ gridColumn: "1 / -1" }}>
                <label htmlFor="campaign_id">Campaign</label>
                <select
                  id="campaign_id"
                  name="campaign_id"
                  defaultValue={contact.campaign_id ?? ""}
                  autoComplete="off"
                >
                  <option value="">None</option>
                  {campaigns.map((campaign) => (
                    <option key={campaign.id} value={campaign.id}>
                      {campaign.name}
                    </option>
                  ))}
                </select>
              </div>
            </div>
            <div className="field">
              <label htmlFor="notes">Notes</label>
              <textarea id="notes" name="notes" defaultValue={contact.notes} autoComplete="off" />
            </div>
            <div>
              <button className="btn" type="submit">
                Save changes
              </button>
            </div>
          </form>
        </div>

        <div className="stack">
          <div className="panel animate-rise stagger-1" style={{ padding: "1.25rem" }}>
            <h2 className="h-display" style={{ margin: "0 0 1rem", fontSize: "1.25rem" }}>
              Convert to project
            </h2>
            <form action={convertContactToProject} className="stack" autoComplete="off">
              <input type="hidden" name="contact_id" value={contact.id} />
              <div className="field">
                <label htmlFor="project_name">Project name</label>
                <input
                  id="project_name"
                  name="name"
                  defaultValue={`${contact.company || contact.name} job`}
                  autoComplete="off"
                />
              </div>
              <div className="field">
                <label htmlFor="address">Job address</label>
                <input id="address" name="address" placeholder="123 Oak Lane" autoComplete="off" />
              </div>
              <div className="field">
                <label htmlFor="template_id">Lifecycle template</label>
                <select id="template_id" name="template_id" required defaultValue="" autoComplete="off">
                  <option value="" disabled>
                    Select template
                  </option>
                  {templates.map((template) => (
                    <option key={template.id} value={template.id}>
                      {template.name} ({template.trade})
                    </option>
                  ))}
                </select>
              </div>
              <div className="field">
                <label htmlFor="project_scope">Project scope / details</label>
                <textarea
                  id="project_scope"
                  name="notes"
                  placeholder="Work included, materials, site constraints, client preferences"
                  defaultValue={contact.notes}
                  autoComplete="off"
                />
              </div>
              <button className="btn" type="submit">
                Create project
              </button>
            </form>
          </div>

          <div className="panel animate-rise stagger-2" style={{ padding: "1.25rem" }}>
            <h2 className="h-display" style={{ margin: "0 0 1rem", fontSize: "1.25rem" }}>
              Follow-ups
            </h2>
            <form action={createFollowUp} className="stack" style={{ marginBottom: "1rem" }} autoComplete="off">
              <input type="hidden" name="contact_id" value={contact.id} />
              <div className="field">
                <label htmlFor="title">Next action</label>
                <input id="title" name="title" placeholder="Call about estimate" required autoComplete="off" />
              </div>
              <div className="field">
                <label htmlFor="due_at">Due</label>
                <input id="due_at" name="due_at" type="date" autoComplete="off" />
              </div>
              <button className="btn btn-secondary" type="submit">
                Add follow-up
              </button>
            </form>
            {followUps.length === 0 ? (
              <p className="muted">No follow-ups yet.</p>
            ) : (
              <ul style={{ margin: 0, paddingLeft: "1.1rem" }}>
                {followUps.map((item) => {
                  const isOpen = item.status === "open";
                  return (
                    <li key={item.id} style={{ marginBottom: "0.55rem" }}>
                      <strong>{item.title}</strong>{" "}
                      <span className={isOpen ? "badge" : "badge badge-muted"}>
                        {isOpen ? "open" : "done"}
                      </span>
                      {item.due_at ? (
                        <span className="muted"> · due {formatDate(item.due_at)}</span>
                      ) : null}
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        </div>
      </section>

      <section className="panel animate-rise stagger-3" style={{ padding: "1.25rem" }}>
        <h2 className="h-display" style={{ margin: "0 0 1rem", fontSize: "1.25rem" }}>
          Interaction history
        </h2>
        <form action={createInteraction} className="stack" style={{ marginBottom: "1.25rem" }} autoComplete="off">
          <input type="hidden" name="contact_id" value={contact.id} />
          <div className="form-grid">
            <div className="field">
              <label htmlFor="interaction_type">Type</label>
              <select id="interaction_type" name="type" defaultValue="call" required autoComplete="off">
                {INTERACTION_TYPES.map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.label}
                  </option>
                ))}
              </select>
            </div>
            <div className="field">
              <label htmlFor="occurred_at">When</label>
              <input
                id="occurred_at"
                name="occurred_at"
                type="datetime-local"
                defaultValue={defaultOccurredAt}
                required
                autoComplete="off"
              />
            </div>
            <div className="field" style={{ gridColumn: "1 / -1" }}>
              <label htmlFor="summary">Summary</label>
              <textarea
                id="summary"
                name="summary"
                placeholder="What was discussed or decided"
                required
                autoComplete="off"
              />
            </div>
          </div>
          <div>
            <button className="btn btn-secondary" type="submit">
              Log interaction
            </button>
          </div>
        </form>
        {interactions.length === 0 ? (
          <p className="muted">No interactions logged yet.</p>
        ) : (
          <ul style={{ margin: 0, paddingLeft: "1.1rem" }}>
            {interactions.map((item) => (
              <li key={item.id} style={{ marginBottom: "0.75rem" }}>
                <strong>
                  {INTERACTION_TYPES.find((entry) => entry.id === item.type)?.label ??
                    item.type}
                </strong>{" "}
                <span className="badge badge-muted">{formatDateTime(item.occurred_at)}</span>
                <p style={{ margin: "0.3rem 0 0" }}>{item.summary}</p>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
