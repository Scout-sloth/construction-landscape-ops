import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";
import { createCampaign } from "@/actions/campaigns";
import { PageHeader } from "@/components/page-header";

function createErrorMessage(reason: string | undefined): string | null {
  switch (reason) {
    case "end_before_start":
      return "End date must be on or after the start date.";
    case "invalid_date":
      return "One of the dates is invalid. Use the date pickers and try again.";
    case "missing_dates":
      return "Proposed start and end dates are required.";
    default:
      return null;
  }
}

export default function NewCampaignPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string }>;
}) {
  return (
    <Suspense fallback={<p className="muted">Loading new campaign form…</p>}>
      <NewCampaignContent searchParams={searchParams} />
    </Suspense>
  );
}

async function NewCampaignContent({
  searchParams,
}: {
  searchParams: Promise<{ error?: string }>;
}) {
  await connection();
  const query = await searchParams;
  const createError = createErrorMessage(query.error);

  return (
    <div className="stack">
      <PageHeader
        eyebrow="Campaigns · New"
        title="New campaign"
        description="Start on Define: name plus proposed start and end dates. Advance the stage rail for audience, launch, and monitoring — same Complete pattern as projects."
        actions={
          <Link className="btn btn-secondary" href="/campaigns">
            Back to campaigns
          </Link>
        }
      />

      {createError ? (
        <p className="badge badge-warn" role="alert" style={{ alignSelf: "flex-start" }}>
          {createError}
        </p>
      ) : null}

      <section className="panel animate-rise stagger-1" style={{ padding: "1.25rem" }}>
        <h2 className="h-display" style={{ margin: "0 0 1rem", fontSize: "1.3rem" }}>
          Define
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
              <label htmlFor="start_date">Proposed start date</label>
              <input
                id="start_date"
                name="start_date"
                type="date"
                required
                autoComplete="off"
              />
            </div>
            <div className="field">
              <label htmlFor="end_date">Proposed end date</label>
              <input
                id="end_date"
                name="end_date"
                type="date"
                required
                autoComplete="off"
              />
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
