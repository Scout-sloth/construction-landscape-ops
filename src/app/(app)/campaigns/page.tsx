import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";
import { PageHeader } from "@/components/page-header";
import { formatDate } from "@/lib/format";
import { listCampaigns } from "@/lib/queries/campaigns";
import { formatCampaignStatus } from "@/lib/types";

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
        title="Advertising campaigns"
        description="Four stages like projects: Define → Audience & communications → In flight → Closeout & monitoring. Advance with Complete; end date auto-moves into closeout. Monitoring stays open."
        actions={
          <Link className="btn" href="/campaigns/new">
            New campaign
          </Link>
        }
      />

      <section className="panel animate-rise stagger-1" style={{ padding: "1.25rem" }}>
        <h2 className="h-display" style={{ margin: "0 0 1rem", fontSize: "1.3rem" }}>
          All campaigns
        </h2>
        {campaigns.length === 0 ? (
          <p className="muted" style={{ margin: 0 }}>
            No campaigns yet.{" "}
            <Link href="/campaigns/new">Create the first one</Link>.
          </p>
        ) : (
          <table className="table">
            <thead>
              <tr>
                <th>Name</th>
                <th>Stage</th>
                <th>Status</th>
                <th>Dates</th>
                <th>Communications</th>
                <th>Recipient groups</th>
              </tr>
            </thead>
            <tbody>
              {campaigns.map((campaign) => (
                <tr key={campaign.id}>
                  <td>
                    <Link href={`/campaigns/${campaign.id}`}>{campaign.name}</Link>
                  </td>
                  <td>
                    <span className="badge">
                      {campaign.active_stage || "Queued"}
                    </span>
                  </td>
                  <td>
                    <span className="badge badge-muted">
                      {formatCampaignStatus(campaign.status)}
                    </span>
                  </td>
                  <td className="muted" style={{ fontSize: "0.88rem", whiteSpace: "nowrap" }}>
                    {campaign.start_date || campaign.end_date
                      ? `${formatDate(campaign.start_date) || "—"} → ${formatDate(campaign.end_date) || "—"}`
                      : "No dates"}
                  </td>
                  <td className="muted">{campaign.communication_count ?? 0}</td>
                  <td className="muted">{campaign.recipient_group_count ?? 0}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>
    </div>
  );
}
