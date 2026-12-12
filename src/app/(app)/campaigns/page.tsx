import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";
import { createCampaign } from "@/actions/campaigns";
import { PageHeader } from "@/components/page-header";
import { listCampaigns } from "@/lib/queries/campaigns";
import { CHANNEL_LABELS } from "@/lib/types";

export default function CampaignsPage() {
  return (
    <Suspense fallback={<p className="muted">Loading campaigns…</p>}>
      <CampaignsContent />
    </Suspense>
  );
}

async function CampaignsContent() {
  await connection();
  const campaigns = await listCampaigns();

  return (
    <div className="stack">
      <PageHeader
        eyebrow="Campaigns"
        title="Advertising intake"
        description="Create campaign shells, track channel and budget, and attach inbound leads from CRM."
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
              <label htmlFor="channel">Channel</label>
              <select id="channel" name="channel" defaultValue="google_ads" autoComplete="off">
                {Object.entries(CHANNEL_LABELS).map(([value, label]) => (
                  <option key={value} value={value}>
                    {label}
                  </option>
                ))}
              </select>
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
              <label htmlFor="start_date">Start</label>
              <input id="start_date" name="start_date" type="date" autoComplete="off" />
            </div>
            <div className="field">
              <label htmlFor="end_date">End</label>
              <input id="end_date" name="end_date" type="date" autoComplete="off" />
            </div>
          </div>
          <div className="field">
            <label htmlFor="notes">Notes</label>
            <textarea id="notes" name="notes" placeholder="Audience, creative notes, landing offer" autoComplete="off" />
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
                <th>Channel</th>
                <th>Status</th>
                <th>Budget</th>
                <th>Leads</th>
              </tr>
            </thead>
            <tbody>
              {campaigns.map((campaign) => (
                <tr key={campaign.id}>
                  <td>
                    <Link href={`/campaigns/${campaign.id}`}>{campaign.name}</Link>
                  </td>
                  <td>{CHANNEL_LABELS[campaign.channel]}</td>
                  <td>
                    <span className="badge">{campaign.status}</span>
                  </td>
                  <td>${Number(campaign.budget).toLocaleString()}</td>
                  <td>{campaign.lead_count ?? 0}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>
    </div>
  );
}
