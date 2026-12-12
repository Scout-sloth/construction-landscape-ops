import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";
import { createContact, updateContactStage } from "@/actions/contacts";
import { PageHeader } from "@/components/page-header";
import { listCampaigns } from "@/lib/queries/campaigns";
import { listContactsByStage } from "@/lib/queries/contacts";
import { PIPELINE_STAGES } from "@/lib/types";

export default function CrmPage() {
  return (
    <Suspense fallback={<p className="muted">Loading CRM…</p>}>
      <CrmContent />
    </Suspense>
  );
}

async function CrmContent() {
  await connection();
  const [grouped, campaigns] = await Promise.all([
    listContactsByStage(),
    listCampaigns(),
  ]);

  return (
    <div className="stack">
      <PageHeader
        eyebrow="CRM"
        title="Prospects & clients"
        description="Capture leads, move them through the pipeline, and convert won deals into projects."
      />

      <section className="panel animate-rise stagger-1" style={{ padding: "1.25rem" }}>
        <h2 className="h-display" style={{ margin: "0 0 1rem", fontSize: "1.3rem" }}>
          Add lead
        </h2>
        <form action={createContact} className="stack" autoComplete="off">
          <div className="form-grid">
            <div className="field">
              <label htmlFor="name">Name</label>
              <input id="name" name="name" required placeholder="Alex Rivera" autoComplete="off" />
            </div>
            <div className="field">
              <label htmlFor="company">Company / site</label>
              <input id="company" name="company" placeholder="Rivera Residence" autoComplete="off" />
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
          <div>
            <button className="btn" type="submit">
              Save lead
            </button>
          </div>
        </form>
      </section>

      <section className="animate-rise stagger-2">
        <div className="row space-between wrap" style={{ marginBottom: "0.85rem" }}>
          <h2 className="h-display" style={{ margin: 0, fontSize: "1.3rem" }}>
            Pipeline board
          </h2>
          <p className="muted" style={{ margin: 0 }}>
            Advance stages or open a contact for follow-ups and conversion.
          </p>
        </div>
        <div className="pipeline">
          {PIPELINE_STAGES.map((stage) => (
            <div key={stage.id} className="pipeline-col">
              <div className="row space-between">
                <strong>{stage.label}</strong>
                <span className="badge">{grouped[stage.id].length}</span>
              </div>
              {grouped[stage.id].map((contact) => (
                <div key={contact.id} className="lead-card">
                  <Link href={`/crm/${contact.id}`} style={{ fontWeight: 600 }}>
                    {contact.name}
                  </Link>
                  <p className="muted" style={{ margin: "0.25rem 0 0.55rem", fontSize: "0.88rem" }}>
                    {contact.company || contact.email || "No company"}
                    {contact.campaign_name ? ` · ${contact.campaign_name}` : ""}
                  </p>
                  <form action={updateContactStage} className="row wrap" autoComplete="off">
                    <input type="hidden" name="id" value={contact.id} />
                    <select
                      name="pipeline_stage"
                      defaultValue={contact.pipeline_stage}
                      autoComplete="off"
                      style={{
                        borderRadius: 999,
                        border: "1px solid var(--line)",
                        padding: "0.3rem 0.55rem",
                        background: "white",
                      }}
                    >
                      {PIPELINE_STAGES.map((option) => (
                        <option key={option.id} value={option.id}>
                          {option.label}
                        </option>
                      ))}
                    </select>
                    <button className="btn btn-ghost" type="submit">
                      Move
                    </button>
                  </form>
                </div>
              ))}
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
