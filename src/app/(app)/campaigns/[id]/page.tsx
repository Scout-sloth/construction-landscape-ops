import Link from "next/link";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { attachLeadToCampaign, updateCampaign } from "@/actions/campaigns";
import { sendCampaignEmails } from "@/actions/email";
import { PageHeader } from "@/components/page-header";
import { isEmailConfigured } from "@/lib/email";
import {
  getCampaign,
  listCampaignLeads,
} from "@/lib/queries/campaigns";
import { listContacts } from "@/lib/queries/contacts";
import { CHANNEL_LABELS } from "@/lib/types";

function emailStatusMessage(
  email: string | undefined,
  reason: string | undefined,
  sent?: string,
  failed?: string,
): string | null {
  if (email === "sent") {
    const sentCount = Number(sent ?? "0");
    const failedCount = Number(failed ?? "0");
    if (failedCount > 0) {
      return `Sent to ${sentCount} client(s); ${failedCount} failed.`;
    }
    return `Email sent to ${sentCount || "selected"} client(s) and logged.`;
  }
  if (email !== "error") return null;
  switch (reason) {
    case "not_configured":
      return "Email is not configured. Add RESEND_API_KEY and RESEND_FROM to .env.local.";
    case "missing_clients":
      return "Select at least one client with an email on their record.";
    case "missing_to":
      return "Selected clients have no email on their records. Add emails in CRM first.";
    case "missing_fields":
      return "Subject and message body are required.";
    default:
      return "Email send failed. With onboarding@resend.dev, send only to your Resend account email.";
  }
}

export default async function CampaignPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{
    email?: string;
    reason?: string;
    sent?: string;
    failed?: string;
  }>;
}) {
  const { id } = await params;
  const query = await searchParams;
  return (
    <Suspense fallback={<p className="muted">Loading campaign…</p>}>
      <CampaignDetail
        id={id}
        email={query.email}
        reason={query.reason}
        sent={query.sent}
        failed={query.failed}
      />
    </Suspense>
  );
}

async function CampaignDetail({
  id,
  email,
  reason,
  sent,
  failed,
}: {
  id: string;
  email?: string;
  reason?: string;
  sent?: string;
  failed?: string;
}) {
  await connection();
  const [campaign, leads, contacts] = await Promise.all([
    getCampaign(id),
    listCampaignLeads(id),
    listContacts(),
  ]);
  if (!campaign) notFound();

  const unattached = contacts.filter((contact) => contact.campaign_id !== campaign.id);
  const emailConfigured = isEmailConfigured();
  const statusMessage = emailStatusMessage(email, reason, sent, failed);
  const audienceWithEmail = leads.filter((lead) => lead.email.trim());
  const otherCrmWithEmail = unattached.filter((contact) => contact.email.trim());

  return (
    <div className="stack">
      <PageHeader
        eyebrow="Campaigns · Detail"
        title={campaign.name}
        description={`${CHANNEL_LABELS[campaign.channel]} · ${campaign.lead_count ?? 0} linked leads`}
        actions={
          <Link className="btn btn-secondary" href="/campaigns">
            All campaigns
          </Link>
        }
      />

      {statusMessage ? (
        <p
          className={email === "sent" ? "badge" : "badge badge-warn"}
          role="status"
          style={{ alignSelf: "flex-start" }}
        >
          {statusMessage}
        </p>
      ) : null}

      <section
        style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "1rem" }}
      >
        <div className="panel animate-rise" style={{ padding: "1.25rem" }}>
          <h2 className="h-display" style={{ margin: "0 0 1rem", fontSize: "1.25rem" }}>
            Campaign settings
          </h2>
          <form action={updateCampaign} className="stack" autoComplete="off">
            <input type="hidden" name="id" value={campaign.id} />
            <div className="form-grid">
              <div className="field">
                <label htmlFor="name">Name</label>
                <input id="name" name="name" defaultValue={campaign.name} required autoComplete="off" />
              </div>
              <div className="field">
                <label htmlFor="channel">Channel</label>
                <select id="channel" name="channel" defaultValue={campaign.channel} autoComplete="off">
                  {Object.entries(CHANNEL_LABELS).map(([value, label]) => (
                    <option key={value} value={value}>
                      {label}
                    </option>
                  ))}
                </select>
              </div>
              <div className="field">
                <label htmlFor="budget">Budget</label>
                <input
                  id="budget"
                  name="budget"
                  type="number"
                  min="0"
                  step="0.01"
                  defaultValue={Number(campaign.budget)}
                  autoComplete="off"
                />
              </div>
              <div className="field">
                <label htmlFor="status">Status</label>
                <select id="status" name="status" defaultValue={campaign.status} autoComplete="off">
                  <option value="draft">Draft</option>
                  <option value="active">Active</option>
                  <option value="paused">Paused</option>
                  <option value="completed">Completed</option>
                </select>
              </div>
              <div className="field">
                <label htmlFor="start_date">Start</label>
                <input
                  id="start_date"
                  name="start_date"
                  type="date"
                  defaultValue={campaign.start_date ?? ""}
                  autoComplete="off"
                />
              </div>
              <div className="field">
                <label htmlFor="end_date">End</label>
                <input
                  id="end_date"
                  name="end_date"
                  type="date"
                  defaultValue={campaign.end_date ?? ""}
                  autoComplete="off"
                />
              </div>
            </div>
            <div className="field">
              <label htmlFor="notes">Notes</label>
              <textarea id="notes" name="notes" defaultValue={campaign.notes} autoComplete="off" />
            </div>
            <div>
              <button className="btn" type="submit">
                Save campaign
              </button>
            </div>
          </form>
        </div>

        <div className="stack">
          <div className="panel animate-rise stagger-1" style={{ padding: "1.25rem" }}>
            <h2 className="h-display" style={{ margin: "0 0 1rem", fontSize: "1.25rem" }}>
              Attach lead
            </h2>
            {unattached.length === 0 ? (
              <p className="muted">All contacts are already linked here, or none exist yet.</p>
            ) : (
              <form action={attachLeadToCampaign} className="stack" autoComplete="off">
                <input type="hidden" name="campaign_id" value={campaign.id} />
                <div className="field">
                  <label htmlFor="contact_id">Contact</label>
                  <select id="contact_id" name="contact_id" required defaultValue="" autoComplete="off">
                    <option value="" disabled>
                      Select contact
                    </option>
                    {unattached.map((contact) => (
                      <option key={contact.id} value={contact.id}>
                        {contact.name}
                        {contact.company ? ` · ${contact.company}` : ""}
                      </option>
                    ))}
                  </select>
                </div>
                <button className="btn btn-secondary" type="submit">
                  Link to campaign
                </button>
              </form>
            )}
          </div>

          <div className="panel animate-rise stagger-2" style={{ padding: "1.25rem" }}>
            <h2 className="h-display" style={{ margin: "0 0 1rem", fontSize: "1.25rem" }}>
              Linked leads
            </h2>
            {leads.length === 0 ? (
              <p className="muted">No leads attached yet.</p>
            ) : (
              <ul style={{ margin: 0, paddingLeft: "1.1rem" }}>
                {leads.map((lead) => (
                  <li key={lead.id} style={{ marginBottom: "0.45rem" }}>
                    <Link href={`/crm/${lead.id}`}>{lead.name}</Link>
                    <span className="muted">
                      {" "}
                      · {lead.pipeline_stage}
                      {lead.company ? ` · ${lead.company}` : ""}
                      {lead.email ? ` · ${lead.email}` : " · no email"}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      </section>

      <section className="panel animate-rise stagger-3" style={{ padding: "1.25rem" }}>
        <h2 className="h-display" style={{ margin: "0 0 0.5rem", fontSize: "1.25rem" }}>
          Send email
        </h2>
        <p className="muted" style={{ margin: "0 0 1rem", maxWidth: 720 }}>
          Pick clients from this campaign audience or CRM. Each recipient address is taken
          from that client record&apos;s email field — not typed freely.
        </p>
        {emailConfigured ? (
          audienceWithEmail.length === 0 && otherCrmWithEmail.length === 0 ? (
            <p className="muted" style={{ margin: 0 }}>
              No clients with an email on file. Add emails in CRM, then return here.
            </p>
          ) : (
            <form action={sendCampaignEmails} className="stack" autoComplete="off">
              <input type="hidden" name="campaign_id" value={campaign.id} />
              {audienceWithEmail.length > 0 ? (
                <fieldset style={{ border: "none", margin: 0, padding: 0 }}>
                  <legend className="muted" style={{ marginBottom: "0.5rem", fontSize: "0.9rem" }}>
                    Campaign audience
                  </legend>
                  <div className="stack" style={{ gap: "0.4rem", marginBottom: "1rem" }}>
                    {audienceWithEmail.map((lead) => (
                      <label
                        key={lead.id}
                        style={{ display: "flex", gap: "0.55rem", alignItems: "flex-start" }}
                      >
                        <input
                          type="checkbox"
                          name="contact_ids"
                          value={lead.id}
                          defaultChecked
                          style={{ marginTop: "0.25rem" }}
                        />
                        <span>
                          {lead.name}
                          <span className="muted">
                            {" "}
                            · {lead.email}
                            {lead.company ? ` · ${lead.company}` : ""}
                          </span>
                        </span>
                      </label>
                    ))}
                  </div>
                </fieldset>
              ) : null}
              {otherCrmWithEmail.length > 0 ? (
                <div className="field">
                  <label htmlFor="extra_contact_id">Also include from CRM</label>
                  <select
                    id="extra_contact_id"
                    name="contact_ids"
                    defaultValue=""
                    autoComplete="off"
                  >
                    <option value="">None</option>
                    {otherCrmWithEmail.map((contact) => (
                      <option key={contact.id} value={contact.id}>
                        {contact.name} · {contact.email}
                        {contact.company ? ` · ${contact.company}` : ""}
                      </option>
                    ))}
                  </select>
                </div>
              ) : null}
              <div className="form-grid">
                <div className="field" style={{ gridColumn: "1 / -1" }}>
                  <label htmlFor="campaign_email_subject">Subject</label>
                  <input
                    id="campaign_email_subject"
                    name="subject"
                    defaultValue={`${campaign.name} update`}
                    required
                    autoComplete="off"
                  />
                </div>
                <div className="field" style={{ gridColumn: "1 / -1" }}>
                  <label htmlFor="campaign_email_body">Message</label>
                  <textarea
                    id="campaign_email_body"
                    name="body"
                    placeholder="Message for selected clients"
                    required
                    rows={4}
                    autoComplete="off"
                  />
                </div>
              </div>
              <div>
                <button className="btn" type="submit">
                  Send to selected clients
                </button>
              </div>
            </form>
          )
        ) : (
          <p className="muted" style={{ margin: 0 }}>
            Configure <code>RESEND_API_KEY</code> and <code>RESEND_FROM</code> in{" "}
            <code>.env.local</code>, then restart the dev server.
          </p>
        )}
      </section>
    </div>
  );
}
