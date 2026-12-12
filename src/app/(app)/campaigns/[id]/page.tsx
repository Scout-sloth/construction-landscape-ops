import Link from "next/link";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { attachLeadToCampaign, updateCampaign } from "@/actions/campaigns";
import { PageHeader } from "@/components/page-header";
import {
  getCampaign,
  listCampaignLeads,
} from "@/lib/queries/campaigns";
import { listContacts } from "@/lib/queries/contacts";
import { CHANNEL_LABELS } from "@/lib/types";

export default async function CampaignPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  return (
    <Suspense fallback={<p className="muted">Loading campaign…</p>}>
      <CampaignDetail id={id} />
    </Suspense>
  );
}

async function CampaignDetail({ id }: { id: string }) {
  await connection();
  const [campaign, leads, contacts] = await Promise.all([
    getCampaign(id),
    listCampaignLeads(id),
    listContacts(),
  ]);
  if (!campaign) notFound();

  const unattached = contacts.filter((contact) => contact.campaign_id !== campaign.id);

  return (
    <div className="stack">
      <PageHeader
        eyebrow="Campaigns · Detail"
        title={campaign.name}
        description={`${CHANNEL_LABELS[campaign.channel]} · ${campaign.lead_count ?? 0} linked leads`}
        actions={
          <Link className="btn btn-secondary" href="/campaigns">
            All campaigns
          </Link>
        }
      />

      <section
        style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "1rem" }}
      >
        <div className="panel animate-rise" style={{ padding: "1.25rem" }}>
          <h2 className="h-display" style={{ margin: "0 0 1rem", fontSize: "1.25rem" }}>
            Campaign settings
          </h2>
          <form action={updateCampaign} className="stack" autoComplete="off">
            <input type="hidden" name="id" value={campaign.id} />
            <div className="form-grid">
              <div className="field">
                <label htmlFor="name">Name</label>
                <input id="name" name="name" defaultValue={campaign.name} required autoComplete="off" />
              </div>
              <div className="field">
                <label htmlFor="channel">Channel</label>
                <select id="channel" name="channel" defaultValue={campaign.channel} autoComplete="off">
                  {Object.entries(CHANNEL_LABELS).map(([value, label]) => (
                    <option key={value} value={value}>
                      {label}
                    </option>
                  ))}
                </select>
              </div>
              <div className="field">
                <label htmlFor="budget">Budget</label>
                <input
                  id="budget"
                  name="budget"
                  type="number"
                  min="0"
                  step="0.01"
                  defaultValue={Number(campaign.budget)}
                  autoComplete="off"
                />
              </div>
              <div className="field">
                <label htmlFor="status">Status</label>
                <select id="status" name="status" defaultValue={campaign.status} autoComplete="off">
                  <option value="draft">Draft</option>
                  <option value="active">Active</option>
                  <option value="paused">Paused</option>
                  <option value="completed">Completed</option>
                </select>
              </div>
              <div className="field">
                <label htmlFor="start_date">Start</label>
                <input
                  id="start_date"
                  name="start_date"
                  type="date"
                  defaultValue={campaign.start_date ?? ""}
                  autoComplete="off"
                />
              </div>
              <div className="field">
                <label htmlFor="end_date">End</label>
                <input
                  id="end_date"
                  name="end_date"
                  type="date"
                  defaultValue={campaign.end_date ?? ""}
                  autoComplete="off"
                />
              </div>
            </div>
            <div className="field">
              <label htmlFor="notes">Notes</label>
              <textarea id="notes" name="notes" defaultValue={campaign.notes} autoComplete="off" />
            </div>
            <div>
              <button className="btn" type="submit">
                Save campaign
              </button>
            </div>
          </form>
        </div>

        <div className="stack">
          <div className="panel animate-rise stagger-1" style={{ padding: "1.25rem" }}>
            <h2 className="h-display" style={{ margin: "0 0 1rem", fontSize: "1.25rem" }}>
              Attach lead
            </h2>
            {unattached.length === 0 ? (
              <p className="muted">All contacts are already linked here, or none exist yet.</p>
            ) : (
              <form action={attachLeadToCampaign} className="stack" autoComplete="off">
                <input type="hidden" name="campaign_id" value={campaign.id} />
                <div className="field">
                  <label htmlFor="contact_id">Contact</label>
                  <select id="contact_id" name="contact_id" required defaultValue="" autoComplete="off">
                    <option value="" disabled>
                      Select contact
                    </option>
                    {unattached.map((contact) => (
                      <option key={contact.id} value={contact.id}>
                        {contact.name}
                        {contact.company ? ` · ${contact.company}` : ""}
                      </option>
                    ))}
                  </select>
                </div>
                <button className="btn btn-secondary" type="submit">
                  Link to campaign
                </button>
              </form>
            )}
          </div>

          <div className="panel animate-rise stagger-2" style={{ padding: "1.25rem" }}>
            <h2 className="h-display" style={{ margin: "0 0 1rem", fontSize: "1.25rem" }}>
              Linked leads
            </h2>
            {leads.length === 0 ? (
              <p className="muted">No leads attached yet.</p>
            ) : (
              <ul style={{ margin: 0, paddingLeft: "1.1rem" }}>
                {leads.map((lead) => (
                  <li key={lead.id} style={{ marginBottom: "0.45rem" }}>
                    <Link href={`/crm/${lead.id}`}>{lead.name}</Link>
                    <span className="muted">
                      {" "}
                      · {lead.pipeline_stage}
                      {lead.company ? ` · ${lead.company}` : ""}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      </section>
    </div>
  );
}
