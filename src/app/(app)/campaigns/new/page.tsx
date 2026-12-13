import Link from "next/link";
import { createCampaign } from "@/actions/campaigns";
import { PageHeader } from "@/components/page-header";

export default function NewCampaignPage() {
  return (
    <div className="stack">
      <PageHeader
        eyebrow="Campaigns · New"
        title="Create campaign"
        description="Step 1 of 2 — name and dates. After create you’ll finish channels, outreach schedule, and email on the setup screen."
        actions={
          <Link className="btn btn-secondary" href="/campaigns">
            Back to campaigns
          </Link>
        }
      />

      <section className="panel animate-rise" style={{ padding: "1.25rem" }}>
        <h2 className="h-display" style={{ margin: "0 0 0.5rem", fontSize: "1.3rem" }}>
          General info
        </h2>
        <p className="muted" style={{ margin: "0 0 1rem" }}>
          Step 1 of 2 — general info only. Channels, outreach schedule, and email come next.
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
          <div className="row wrap" style={{ gap: "0.65rem" }}>
            <button className="btn" type="submit">
              Create and continue setup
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
