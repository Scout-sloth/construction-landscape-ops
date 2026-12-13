import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";
import { createContact } from "@/actions/contacts";
import { PageHeader } from "@/components/page-header";
import { listCampaigns } from "@/lib/queries/campaigns";
import { PIPELINE_STAGES } from "@/lib/types";

export default function NewClientPage() {
  return (
    <Suspense fallback={<p className="muted">Loading new client form…</p>}>
      <NewClientContent />
    </Suspense>
  );
}

async function NewClientContent() {
  await connection();
  const campaigns = await listCampaigns();

  return (
    <div className="stack">
      <PageHeader
        eyebrow="CRM · New"
        title="New client"
        description="Capture a lead or client, then open their record for follow-ups and conversion."
        actions={
          <Link className="btn btn-secondary" href="/crm">
            Back to clients
          </Link>
        }
      />

      <section className="panel animate-rise stagger-1" style={{ padding: "1.25rem" }}>
        <h2 className="h-display" style={{ margin: "0 0 1rem", fontSize: "1.3rem" }}>
          Contact details
        </h2>
        <form action={createContact} className="stack" autoComplete="off">
          <div className="form-grid">
            <div className="field">
              <label htmlFor="name">Name</label>
              <input id="name" name="name" required placeholder="Alex Rivera" autoComplete="off" />
            </div>
            <div className="field">
              <label htmlFor="company">Address</label>
              <input id="company" name="company" placeholder="123 Oak Lane" autoComplete="off" />
            </div>
            <div className="field">
              <label htmlFor="email">Email</label>
              <input id="email" name="email" type="email" placeholder="alex@example.com" autoComplete="off" />
            </div>
            <div className="field">
              <label htmlFor="phone">Phone</label>
              <input id="phone" name="phone" placeholder="(555) 010-2200" autoComplete="off" />
            </div>
            <div className="field">
              <label htmlFor="pipeline_stage">Pipeline stage</label>
              <select id="pipeline_stage" name="pipeline_stage" defaultValue="new" autoComplete="off">
                {PIPELINE_STAGES.map((stage) => (
                  <option key={stage.id} value={stage.id}>
                    {stage.label}
                  </option>
                ))}
              </select>
            </div>
            <div className="field">
              <label htmlFor="campaign_id">Source campaign</label>
              <select id="campaign_id" name="campaign_id" defaultValue="" autoComplete="off">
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
            <textarea id="notes" name="notes" placeholder="Scope, budget hints, referral notes" autoComplete="off" />
          </div>
          <div className="row wrap" style={{ gap: "0.65rem" }}>
            <button className="btn" type="submit">
              Save client
            </button>
            <Link className="btn btn-ghost" href="/crm">
              Cancel
            </Link>
          </div>
        </form>
      </section>
    </div>
  );
}
