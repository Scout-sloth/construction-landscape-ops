import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";
import { createCampaign } from "@/actions/campaigns";
import { PageHeader } from "@/components/page-header";
import { listActiveCampaigns } from "@/lib/queries/campaigns";
import { formatChannels } from "@/lib/types";

export default function CampaignsPage() {
  return (
    <Suspense fallback={<p className="muted">Loading campaigns…</p>}>
      <CampaignsContent />
    </Suspense>
  );
}

async function CampaignsContent() {
  await connection();
  const campaigns = await listActiveCampaigns();

  return (
    <div className="stack">
      <PageHeader
        eyebrow="Campaigns"
        title="Active campaigns"
        description="Create with name and dates, then finish channels, outreach schedule, and email on the campaign setup screen."
        actions={
          <div className="row wrap" style={{ gap: "0.5rem" }}>
            <Link className="btn btn-secondary" href="/assets">
              Asset library
            </Link>
            <Link className="btn btn-secondary" href="/campaigns/templates/new">
              Create campaign template
            </Link>
          </div>
        }
      />

      <section className="panel animate-rise" style={{ padding: "1.25rem" }}>
        <h2 className="h-display" style={{ margin: "0 0 0.5rem", fontSize: "1.3rem" }}>
          New campaign
        </h2>
        <p className="muted" style={{ margin: "0 0 1rem" }}>
          Step 1 of 2 — general info only. After create you&apos;ll set channels, outreach schedule, and email.
        </p>
        <form action={createCampaign} className="stack" autoComplete="off">
          <div className="form-grid">
            <div className="field" style={{ gridColumn: "1 / -1" }}>
              <label htmlFor="name">Campaign name</label>
              <input id="name" name="name" required placeholder="Spring patio push" autoComplete="off" />
            </div>
            <div className="field">
              <label htmlFor="start_date">Start date</label>
              <input id="start_date" name="start_date" type="date" autoComplete="off" />
            </div>
            <div className="field">
              <label htmlFor="end_date">End date</label>
              <input id="end_date" name="end_date" type="date" autoComplete="off" />
            </div>
          </div>
          <div>
            <button className="btn" type="submit">
              Create and continue setup
            </button>
          </div>
        </form>
      </section>

      <section className="panel animate-rise stagger-1" style={{ padding: "1.25rem" }}>
        <h2 className="h-display" style={{ margin: "0 0 1rem", fontSize: "1.3rem" }}>
          Campaigns
        </h2>
        {campaigns.length === 0 ? (
          <p className="muted" style={{ margin: 0 }}>
            No active campaigns yet. Use the form above to create one
            {" · "}
            <Link href="/campaigns/templates/new">Create a template</Link>.
          </p>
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
    </div>
  );
}
