import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";
import { createCampaignTemplate } from "@/actions/campaigns";
import { PageHeader } from "@/components/page-header";
import { listCampaignTemplates } from "@/lib/queries/campaigns";
import { CHANNEL_OPTIONS, formatChannels, normalizeChannels } from "@/lib/types";

export default function NewCampaignTemplatePage() {
  return (
    <Suspense fallback={<p className="muted">Loading template form…</p>}>
      <NewCampaignTemplateContent />
    </Suspense>
  );
}

async function NewCampaignTemplateContent() {
  await connection();
  const templates = await listCampaignTemplates();

  return (
    <div className="stack">
      <PageHeader
        eyebrow="Campaigns · Template"
        title="Create campaign template"
        description="Save reusable channel mix, budget, notes, and email copy. Apply when defining a campaign (stage 1), or save from any campaign page."
        actions={
          <Link className="btn btn-secondary" href="/campaigns">
            Back to campaigns
          </Link>
        }
      />

      <section className="panel animate-rise" style={{ padding: "1.25rem" }}>
        <h2 className="h-display" style={{ margin: "0 0 1rem", fontSize: "1.3rem" }}>
          Template details
        </h2>
        <form action={createCampaignTemplate} className="stack" autoComplete="off">
          <div className="form-grid">
            <div className="field" style={{ gridColumn: "1 / -1" }}>
              <label htmlFor="name">Template name</label>
              <input
                id="name"
                name="name"
                required
                placeholder="Spring patio email kit"
                autoComplete="off"
              />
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
            </div>
            <div className="field">
              <label htmlFor="budget">Budget</label>
              <input
                id="budget"
                name="budget"
                type="number"
                min="0"
                step="0.01"
                defaultValue={0}
                autoComplete="off"
              />
            </div>
            <div className="field" style={{ gridColumn: "1 / -1" }}>
              <label htmlFor="message_subject">Default email subject</label>
              <input
                id="message_subject"
                name="message_subject"
                placeholder="Subject line for campaigns using this template"
                autoComplete="off"
              />
            </div>
            <div className="field" style={{ gridColumn: "1 / -1" }}>
              <label htmlFor="message_body">Default email body</label>
              <textarea
                id="message_body"
                name="message_body"
                placeholder="Message draft"
                rows={4}
                autoComplete="off"
              />
            </div>
            <div className="field" style={{ gridColumn: "1 / -1" }}>
              <label htmlFor="notes">Notes</label>
              <textarea
                id="notes"
                name="notes"
                placeholder="Audience, offers, timing notes"
                autoComplete="off"
              />
            </div>
          </div>
          <div className="row wrap" style={{ gap: "0.65rem" }}>
            <button className="btn" type="submit">
              Save template
            </button>
            <Link className="btn btn-ghost" href="/campaigns">
              Cancel
            </Link>
          </div>
        </form>
      </section>

      <section className="panel animate-rise stagger-1" style={{ padding: "1.25rem" }}>
        <h2 className="h-display" style={{ margin: "0 0 0.5rem", fontSize: "1.3rem" }}>
          Saved templates
        </h2>
        <p className="muted" style={{ marginTop: 0 }}>
          Templates already on file. Pick one when creating a campaign, or apply on the Define stage.
        </p>
        {templates.length === 0 ? (
          <p className="muted" style={{ marginBottom: 0 }}>
            No templates yet.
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
