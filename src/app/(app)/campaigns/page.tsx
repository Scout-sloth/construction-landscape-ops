import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";
import { createCampaign } from "@/actions/campaigns";
import { PageHeader } from "@/components/page-header";
import {
  listCampaigns,
  listCampaignTemplates,
} from "@/lib/queries/campaigns";
import {
  CHANNEL_OPTIONS,
  formatChannels,
  normalizeChannels,
} from "@/lib/types";

export default function CampaignsPage() {
  return (
    <Suspense fallback={<p className="muted">Loading campaigns…</p>}>
      <CampaignsContent />
    </Suspense>
  );
}

async function CampaignsContent() {
  await connection();
  const [campaigns, templates] = await Promise.all([
    listCampaigns(),
    listCampaignTemplates(),
  ]);

  return (
    <div className="stack">
      <PageHeader
        eyebrow="Campaigns"
        title="Outreach campaigns"
        description="Plan multi-channel outreach with begin, schedule, and end dates. Email is live today; save reusable templates for the next push."
      />

      <section className="panel animate-rise" style={{ padding: "1.25rem" }}>
        <h2 className="h-display" style={{ margin: "0 0 1rem", fontSize: "1.3rem" }}>
          New campaign
        </h2>
        <form action={createCampaign} className="stack" autoComplete="off">
          <div className="form-grid">
            <div className="field">
              <label htmlFor="name">Name</label>
              <input id="name" name="name" required placeholder="Spring patio push" autoComplete="off" />
            </div>
            <div className="field">
              <label htmlFor="template_id">Start from template</label>
              <select id="template_id" name="template_id" defaultValue="" autoComplete="off">
                <option value="">Blank campaign</option>
                {templates.map((template) => (
                  <option key={template.id} value={template.id}>
                    {template.name}
                  </option>
                ))}
              </select>
            </div>
            <div className="field" style={{ gridColumn: "1 / -1" }}>
              <span style={{ fontSize: "0.82rem", fontWeight: 600 }}>Channels</span>
              <div style={{ display: "flex", flexWrap: "wrap", gap: "0.85rem", marginTop: "0.35rem" }}>
                {CHANNEL_OPTIONS.map((option) => (
                  <label
                    key={option.id}
                    style={{
                      display: "flex",
                      gap: "0.4rem",
                      alignItems: "center",
                      opacity: option.available ? 1 : 0.55,
                    }}
                  >
                    <input
                      type="checkbox"
                      name="channels"
                      value={option.id}
                      defaultChecked={option.id === "email"}
                      disabled={!option.available}
                    />
                    <span>{option.label}</span>
                  </label>
                ))}
              </div>
              <p className="muted" style={{ margin: "0.35rem 0 0", fontSize: "0.82rem" }}>
                Multi-channel ready — email works now; SMS stays available for later.
              </p>
            </div>
            <div className="field">
              <label htmlFor="budget">Budget</label>
              <input id="budget" name="budget" type="number" min="0" step="0.01" defaultValue="0" autoComplete="off" />
            </div>
            <div className="field">
              <label htmlFor="status">Status</label>
              <select id="status" name="status" defaultValue="draft" autoComplete="off">
                <option value="draft">Draft</option>
                <option value="active">Active</option>
                <option value="paused">Paused</option>
                <option value="completed">Completed</option>
              </select>
            </div>
            <div className="field">
              <label htmlFor="start_date">Begin date</label>
              <input id="start_date" name="start_date" type="date" autoComplete="off" />
            </div>
            <div className="field">
              <label htmlFor="outreach_scheduled_on">Outreach scheduled</label>
              <input
                id="outreach_scheduled_on"
                name="outreach_scheduled_on"
                type="date"
                autoComplete="off"
              />
            </div>
            <div className="field">
              <label htmlFor="end_date">End date</label>
              <input id="end_date" name="end_date" type="date" autoComplete="off" />
            </div>
          </div>
          <div className="field">
            <label htmlFor="notes">Notes</label>
            <textarea id="notes" name="notes" placeholder="Audience, offer, creative notes" autoComplete="off" />
          </div>
          <div className="form-grid">
            <div className="field" style={{ gridColumn: "1 / -1" }}>
              <label htmlFor="message_subject">Default email subject</label>
              <input
                id="message_subject"
                name="message_subject"
                placeholder="Optional — used when sending and when saving as a template"
                autoComplete="off"
              />
            </div>
            <div className="field" style={{ gridColumn: "1 / -1" }}>
              <label htmlFor="message_body">Default email body</label>
              <textarea
                id="message_body"
                name="message_body"
                placeholder="Optional message draft"
                rows={3}
                autoComplete="off"
              />
            </div>
          </div>
          <div>
            <button className="btn" type="submit">
              Create campaign
            </button>
          </div>
        </form>
      </section>

      <section className="panel animate-rise stagger-1" style={{ padding: "1.25rem" }}>
        <h2 className="h-display" style={{ margin: "0 0 1rem", fontSize: "1.3rem" }}>
          Campaigns
        </h2>
        {campaigns.length === 0 ? (
          <p className="muted">No campaigns yet.</p>
        ) : (
          <table className="table">
            <thead>
              <tr>
                <th>Name</th>
                <th>Channels</th>
                <th>Lifecycle</th>
                <th>Status</th>
                <th>Sent</th>
                <th>Responses</th>
                <th>Leads</th>
              </tr>
            </thead>
            <tbody>
              {campaigns.map((campaign) => (
                <tr key={campaign.id}>
                  <td>
                    <Link href={`/campaigns/${campaign.id}`}>{campaign.name}</Link>
                  </td>
                  <td>{formatChannels(campaign.channels)}</td>
                  <td className="muted" style={{ fontSize: "0.88rem" }}>
                    {campaign.start_date || "—"}
                    {" → "}
                    {campaign.outreach_scheduled_on || "sched. —"}
                    {" → "}
                    {campaign.end_date || "—"}
                  </td>
                  <td>
                    <span className="badge">{campaign.status}</span>
                  </td>
                  <td>{Number(campaign.emails_sent) || 0}</td>
                  <td>{Number(campaign.responses_received) || 0}</td>
                  <td>{campaign.lead_count ?? 0}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>

      <section className="panel animate-rise stagger-2" style={{ padding: "1.25rem" }}>
        <h2 className="h-display" style={{ margin: "0 0 0.5rem", fontSize: "1.3rem" }}>
          Saved templates
        </h2>
        <p className="muted" style={{ marginTop: 0 }}>
          Reuse channel mix, budget, notes, and email copy. Create templates from any campaign detail page.
        </p>
        {templates.length === 0 ? (
          <p className="muted" style={{ marginBottom: 0 }}>
            No templates yet. Open a campaign and use &quot;Save as template&quot;.
          </p>
        ) : (
          <div
            style={{
              display: "grid",
              gridTemplateColumns: "repeat(2, minmax(0, 1fr))",
              gap: "0.85rem",
              marginTop: "1rem",
            }}
          >
            {templates.map((template) => (
              <div
                key={template.id}
                style={{
                  padding: "1rem",
                  borderRadius: 14,
                  border: "1px solid var(--line)",
                  background: "rgba(255,255,255,0.7)",
                }}
              >
                <p className="eyebrow">{formatChannels(template.channels)}</p>
                <h3 className="h-display" style={{ margin: "0.35rem 0", fontSize: "1.15rem" }}>
                  {template.name}
                </h3>
                <p className="muted" style={{ margin: 0 }}>
                  Budget ${Number(template.budget).toLocaleString()}
                  {normalizeChannels(template.channels).includes("email") && template.message_subject
                    ? ` · ${template.message_subject}`
                    : ""}
                </p>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
