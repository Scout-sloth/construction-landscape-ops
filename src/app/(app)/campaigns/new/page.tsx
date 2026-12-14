import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";
import { createCampaign } from "@/actions/campaigns";
import { PageHeader } from "@/components/page-header";
import { CAMPAIGN_STATUSES } from "@/lib/types";

export default function NewCampaignPage() {
  return (
    <Suspense fallback={<p className="muted">Loading new campaign form…</p>}>
      <NewCampaignContent />
    </Suspense>
  );
}

async function NewCampaignContent() {
  await connection();

  return (
    <div className="stack">
      <PageHeader
        eyebrow="Campaigns · New"
        title="New campaign"
        description="Set the date range first. Stay in Draft while editing; Ready to launch locks name, notes, start date, and recipient groups, then auto-starts on the start date."
        actions={
          <Link className="btn btn-secondary" href="/campaigns">
            Back to campaigns
          </Link>
        }
      />

      <section className="panel animate-rise stagger-1" style={{ padding: "1.25rem" }}>
        <h2 className="h-display" style={{ margin: "0 0 1rem", fontSize: "1.3rem" }}>
          Campaign details
        </h2>
        <form action={createCampaign} className="stack" autoComplete="off">
          <div className="form-grid">
            <div className="field" style={{ gridColumn: "1 / -1" }}>
              <label htmlFor="name">Name</label>
              <input
                id="name"
                name="name"
                required
                placeholder="Spring landscaping outreach"
                autoComplete="off"
              />
            </div>
            <div className="field">
              <label htmlFor="status">Status</label>
              <select id="status" name="status" defaultValue="draft" autoComplete="off">
                {CAMPAIGN_STATUSES.map((status) => (
                  <option key={status.id} value={status.id}>
                    {status.label}
                  </option>
                ))}
              </select>
            </div>
            <div className="field">
              <label htmlFor="start_date">Start date</label>
              <input id="start_date" name="start_date" type="date" autoComplete="off" />
            </div>
            <div className="field">
              <label htmlFor="end_date">End date</label>
              <input id="end_date" name="end_date" type="date" autoComplete="off" />
            </div>
            <div className="field" style={{ gridColumn: "1 / -1" }}>
              <label htmlFor="notes">Notes</label>
              <textarea
                id="notes"
                name="notes"
                rows={3}
                placeholder="Goals, offers, creative direction"
                autoComplete="off"
              />
            </div>
          </div>
          <div className="row wrap" style={{ gap: "0.65rem" }}>
            <button className="btn" type="submit">
              Create campaign
            </button>
            <Link className="btn btn-ghost" href="/campaigns">
              Cancel
            </Link>
          </div>
        </form>
      </section>
    </div>
  );
}
