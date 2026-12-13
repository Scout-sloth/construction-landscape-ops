import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";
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
        description="Open a campaign to continue setup, or create a new campaign or template."
        actions={
          <div className="row wrap" style={{ gap: "0.65rem" }}>
            <Link className="btn" href="/campaigns/new">
              Create new campaign
            </Link>
            <Link className="btn btn-secondary" href="/campaigns/templates/new">
              Create campaign template
            </Link>
          </div>
        }
      />

      <section className="panel animate-rise" style={{ padding: "1.25rem" }}>
        <h2 className="h-display" style={{ margin: "0 0 1rem", fontSize: "1.3rem" }}>
          Campaigns
        </h2>
        {campaigns.length === 0 ? (
          <p className="muted" style={{ margin: 0 }}>
            No active campaigns yet.{" "}
            <Link href="/campaigns/new">Create the first campaign</Link>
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
