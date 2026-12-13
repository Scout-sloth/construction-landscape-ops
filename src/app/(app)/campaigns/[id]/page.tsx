import Link from "next/link";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import {
  applyAssetToCampaignCopy,
  attachAssetToCampaign,
  detachAssetFromCampaign,
} from "@/actions/assets";
import {
  attachLeadToCampaign,
  recordCampaignResponse,
  saveCampaignAsTemplate,
  updateCampaign,
} from "@/actions/campaigns";
import { sendCampaignEmails } from "@/actions/email";
import { PageHeader } from "@/components/page-header";
import { isEmailConfigured } from "@/lib/email";
import {
  listCampaignAssets,
  listUnlinkedAssets,
} from "@/lib/queries/assets";
import {
  getCampaign,
  listCampaignLeads,
  listCampaignResponses,
} from "@/lib/queries/campaigns";
import { listContacts } from "@/lib/queries/contacts";
import {
  CHANNEL_OPTIONS,
  formatAssetType,
  formatChannels,
  normalizeChannels,
} from "@/lib/types";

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
  const [campaign, leads, contacts, responses, linkedAssets, availableAssets] =
    await Promise.all([
      getCampaign(id),
      listCampaignLeads(id),
      listContacts(),
      listCampaignResponses(id),
      listCampaignAssets(id),
      listUnlinkedAssets(id),
    ]);
  if (!campaign) notFound();

  const selectedChannels = new Set(normalizeChannels(campaign.channels));
  const unattached = contacts.filter((contact) => contact.campaign_id !== campaign.id);
  const emailConfigured = isEmailConfigured();
  const statusMessage = emailStatusMessage(email, reason, sent, failed);
  const audienceWithEmail = leads.filter((lead) => lead.email.trim());
  const otherCrmWithEmail = unattached.filter((contact) => contact.email.trim());
  const responseContacts = leads.length > 0 ? leads : contacts;

  return (
    <div className="stack">
      <PageHeader
        eyebrow="Campaigns · Setup"
        title={campaign.name}
        description={`Step 2 — set channels, outreach schedule, and email. ${formatChannels(campaign.channels)} · ${campaign.lead_count ?? 0} linked leads · ${Number(campaign.responses_received) || 0} responses`}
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
        className="panel animate-rise"
        style={{
          padding: "1.1rem 1.25rem",
          display: "grid",
          gridTemplateColumns: "repeat(auto-fit, minmax(140px, 1fr))",
          gap: "0.85rem",
        }}
      >
        <Metric label="Begin" value={campaign.start_date || "—"} />
        <Metric label="Outreach scheduled" value={campaign.outreach_scheduled_on || "—"} />
        <Metric label="End" value={campaign.end_date || "—"} />
        <Metric
          label="Metrics"
          value={`${Number(campaign.emails_sent) || 0} sent · ${Number(campaign.responses_received) || 0} responses`}
        />
      </section>

      <section
        style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "1rem" }}
      >
        <div className="panel animate-rise" style={{ padding: "1.25rem" }}>
          <h2 className="h-display" style={{ margin: "0 0 0.5rem", fontSize: "1.25rem" }}>
            Campaign setup
          </h2>
          <p className="muted" style={{ margin: "0 0 1rem" }}>
            Finish channels, outreach schedule, and default email copy here.
          </p>
          <form action={updateCampaign} className="stack" autoComplete="off">
            <input type="hidden" name="id" value={campaign.id} />
            <div className="form-grid">
              <div className="field">
                <label htmlFor="name">Name</label>
                <input id="name" name="name" defaultValue={campaign.name} required autoComplete="off" />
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
                        defaultChecked={selectedChannels.has(option.id) || option.id === "email"}
                        disabled={!option.available}
                      />
                      <span>{option.label}</span>
                    </label>
                  ))}
                </div>
                <p className="muted" style={{ margin: "0.35rem 0 0", fontSize: "0.82rem" }}>
                  Email works now; SMS stays available for later.
                </p>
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
                <label htmlFor="start_date">Start date</label>
                <input
                  id="start_date"
                  name="start_date"
                  type="date"
                  defaultValue={campaign.start_date ?? ""}
                  autoComplete="off"
                />
              </div>
              <div className="field">
                <label htmlFor="outreach_scheduled_on">Outreach scheduled</label>
                <input
                  id="outreach_scheduled_on"
                  name="outreach_scheduled_on"
                  type="date"
                  defaultValue={campaign.outreach_scheduled_on ?? ""}
                  autoComplete="off"
                />
              </div>
              <div className="field">
                <label htmlFor="end_date">End date</label>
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
            <div className="field">
              <label htmlFor="message_subject">Default email subject</label>
              <input
                id="message_subject"
                name="message_subject"
                defaultValue={campaign.message_subject}
                placeholder="Used when sending and when saving as a template"
                autoComplete="off"
              />
            </div>
            <div className="field">
              <label htmlFor="message_body">Default email body</label>
              <textarea
                id="message_body"
                name="message_body"
                defaultValue={campaign.message_body}
                placeholder="Message draft for this campaign"
                rows={3}
                autoComplete="off"
              />
            </div>
            <div>
              <button className="btn" type="submit">
                Save setup
              </button>
            </div>
          </form>
        </div>

        <div className="stack">
          <div className="panel animate-rise stagger-1" style={{ padding: "1.25rem" }}>
            <h2 className="h-display" style={{ margin: "0 0 1rem", fontSize: "1.25rem" }}>
              Log a response
            </h2>
            <p className="muted" style={{ marginTop: 0 }}>
              MVP tally: each save increments responses received
              ({Number(campaign.responses_received) || 0} so far) and optionally notes the client history.
            </p>
            <form action={recordCampaignResponse} className="stack" autoComplete="off">
              <input type="hidden" name="campaign_id" value={campaign.id} />
              <div className="field">
                <label htmlFor="response_contact_id">Contact (optional)</label>
                <select
                  id="response_contact_id"
                  name="contact_id"
                  defaultValue=""
                  autoComplete="off"
                >
                  <option value="">No linked contact</option>
                  {responseContacts.map((contact) => (
                    <option key={contact.id} value={contact.id}>
                      {contact.name}
                      {contact.company ? ` · ${contact.company}` : ""}
                    </option>
                  ))}
                </select>
              </div>
              <div className="field">
                <label htmlFor="response_note">Note</label>
                <textarea
                  id="response_note"
                  name="note"
                  placeholder="Interested in estimate / called back / booked visit"
                  autoComplete="off"
                />
              </div>
              <button className="btn" type="submit">
                Record response
              </button>
            </form>
            {responses.length > 0 ? (
              <ul style={{ margin: "1rem 0 0", paddingLeft: "1.1rem" }}>
                {responses.map((response) => (
                  <li key={response.id} style={{ marginBottom: "0.4rem" }}>
                    <span>
                      {response.contact_name ? (
                        response.contact_id ? (
                          <Link href={`/crm/${response.contact_id}`}>
                            {response.contact_name}
                          </Link>
                        ) : (
                          response.contact_name
                        )
                      ) : (
                        "Unlinked"
                      )}
                    </span>
                    <span className="muted">
                      {" "}
                      · {response.note}
                      {" · "}
                      {new Date(response.recorded_at).toLocaleString("en-US", {
                        timeZone: "America/Los_Angeles",
                      })}{" "}
                      PT
                    </span>
                  </li>
                ))}
              </ul>
            ) : null}
          </div>

          <div className="panel animate-rise stagger-2" style={{ padding: "1.25rem" }}>
            <h2 className="h-display" style={{ margin: "0 0 1rem", fontSize: "1.25rem" }}>
              Save as template
            </h2>
            <p className="muted" style={{ marginTop: 0 }}>
              Keeps channels, budget, notes, and email copy for reuse from Create campaign template.
            </p>
            <form action={saveCampaignAsTemplate} className="stack" autoComplete="off">
              <input type="hidden" name="campaign_id" value={campaign.id} />
              <div className="field">
                <label htmlFor="template_name">Template name</label>
                <input
                  id="template_name"
                  name="template_name"
                  defaultValue={`${campaign.name} template`}
                  required
                  autoComplete="off"
                />
              </div>
              <button className="btn btn-secondary" type="submit">
                Save as template
              </button>
            </form>
          </div>

          <div className="panel animate-rise stagger-2" style={{ padding: "1.25rem" }}>
            <h2 className="h-display" style={{ margin: "0 0 0.5rem", fontSize: "1.25rem" }}>
              Campaign assets
            </h2>
            <p className="muted" style={{ marginTop: 0 }}>
              Attach reusable email, SMS, flyer, or custom assets from the{" "}
              <Link href="/assets">asset library</Link>. Apply copy to fill this
              campaign&apos;s email fields.
            </p>
            {linkedAssets.length === 0 ? (
              <p className="muted">No assets linked yet.</p>
            ) : (
              <ul style={{ margin: "0 0 1rem", paddingLeft: "1.1rem" }}>
                {linkedAssets.map((link) => (
                  <li key={link.id} style={{ marginBottom: "0.65rem" }}>
                    <div className="row wrap" style={{ gap: "0.5rem", alignItems: "center" }}>
                      <Link href={`/assets/${link.asset_id}`}>
                        {link.asset_name ?? "Asset"}
                      </Link>
                      <span className="badge">
                        {formatAssetType(link.asset_type)}
                      </span>
                    </div>
                    {link.asset_subject ? (
                      <p className="muted" style={{ margin: "0.2rem 0 0", fontSize: "0.85rem" }}>
                        {link.asset_subject}
                      </p>
                    ) : null}
                    <div className="row wrap" style={{ gap: "0.45rem", marginTop: "0.4rem" }}>
                      <form action={applyAssetToCampaignCopy} autoComplete="off">
                        <input type="hidden" name="campaign_id" value={campaign.id} />
                        <input type="hidden" name="asset_id" value={link.asset_id} />
                        <button className="btn btn-ghost" type="submit" style={{ padding: "0.25rem 0.55rem", fontSize: "0.82rem" }}>
                          Apply copy
                        </button>
                      </form>
                      <form action={detachAssetFromCampaign} autoComplete="off">
                        <input type="hidden" name="campaign_id" value={campaign.id} />
                        <input type="hidden" name="link_id" value={link.id} />
                        <button className="btn btn-ghost" type="submit" style={{ padding: "0.25rem 0.55rem", fontSize: "0.82rem" }}>
                          Remove
                        </button>
                      </form>
                    </div>
                  </li>
                ))}
              </ul>
            )}
            {availableAssets.length === 0 ? (
              <p className="muted" style={{ marginBottom: 0 }}>
                {linkedAssets.length > 0
                  ? "All library assets are already linked."
                  : (
                    <>
                      No assets in the library yet.{" "}
                      <Link href="/assets/new">Create one</Link>.
                    </>
                  )}
              </p>
            ) : (
              <form action={attachAssetToCampaign} className="stack" autoComplete="off">
                <input type="hidden" name="campaign_id" value={campaign.id} />
                <div className="field">
                  <label htmlFor="asset_id">Add from library</label>
                  <select id="asset_id" name="asset_id" required defaultValue="" autoComplete="off">
                    <option value="" disabled>
                      Select asset
                    </option>
                    {availableAssets.map((asset) => (
                      <option key={asset.id} value={asset.id}>
                        {formatAssetType(asset.asset_type)} · {asset.name}
                      </option>
                    ))}
                  </select>
                </div>
                <button className="btn btn-secondary" type="submit">
                  Attach asset
                </button>
              </form>
            )}
          </div>

          <div className="panel animate-rise stagger-2" style={{ padding: "1.25rem" }}>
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

          <div className="panel animate-rise stagger-3" style={{ padding: "1.25rem" }}>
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
          Working channel for MVP. Each successful send increments emails sent on this campaign.
          Recipient addresses come from client records — not typed freely.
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
                    defaultValue={
                      campaign.message_subject.trim() || `${campaign.name} update`
                    }
                    required
                    autoComplete="off"
                  />
                </div>
                <div className="field" style={{ gridColumn: "1 / -1" }}>
                  <label htmlFor="campaign_email_body">Message</label>
                  <textarea
                    id="campaign_email_body"
                    name="body"
                    defaultValue={campaign.message_body}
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

function Metric({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <p className="eyebrow" style={{ margin: 0 }}>
        {label}
      </p>
      <p style={{ margin: "0.35rem 0 0", fontWeight: 600 }}>{value}</p>
    </div>
  );
}
