import Link from "next/link";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import {
  addAssetAsScheduledOutreach,
  removeCampaignOutreach,
  updateCampaignOutreach,
} from "@/actions/assets";
import {
  advanceCampaignStage,
  applyCampaignTemplate,
  attachLeadToCampaign,
  recordCampaignResponse,
  saveCampaignAsTemplate,
  updateCampaignChannels,
  updateCampaignDefinition,
} from "@/actions/campaigns";
import { sendCampaignEmails } from "@/actions/email";
import { CampaignEmailFields } from "@/components/campaign-email-fields";
import { PageHeader } from "@/components/page-header";
import { isEmailConfigured } from "@/lib/email";
import {
  listAssets,
  listCampaignOutreaches,
  listUnlinkedAssets,
} from "@/lib/queries/assets";
import {
  getCampaign,
  listCampaignLeads,
  listCampaignResponses,
  listCampaignStages,
  listCampaignTemplates,
} from "@/lib/queries/campaigns";
import { listContacts } from "@/lib/queries/contacts";
import {
  CHANNEL_OPTIONS,
  formatAssetType,
  formatChannels,
  normalizeChannels,
  type CampaignOutreach,
  type CampaignStage,
  type CampaignStageKey,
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

function stageActionLabel(key: CampaignStageKey): string {
  switch (key) {
    case "define":
      return "Complete define";
    case "channels_messages":
      return "Complete channels";
    case "begin":
      return "Begin campaign";
    case "track":
      return "Ready to conclude";
    case "conclude":
      return "Conclude campaign";
    default:
      return "Complete";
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
  const [
    campaign,
    stages,
    leads,
    contacts,
    responses,
    outreaches,
    availableAssets,
    emailAssets,
    templates,
  ] = await Promise.all([
    getCampaign(id),
    listCampaignStages(id),
    listCampaignLeads(id),
    listContacts(),
    listCampaignResponses(id),
    listCampaignOutreaches(id),
    listUnlinkedAssets(id),
    listAssets("email"),
    listCampaignTemplates(),
  ]);
  if (!campaign) notFound();

  const selectedChannels = new Set(normalizeChannels(campaign.channels));
  const unattached = contacts.filter((contact) => contact.campaign_id !== campaign.id);
  const emailConfigured = isEmailConfigured();
  const statusMessage = emailStatusMessage(email, reason, sent, failed);
  const audienceWithEmail = leads.filter((lead) => lead.email.trim());
  const otherCrmWithEmail = unattached.filter((contact) => contact.email.trim());
  const responseContacts = leads.length > 0 ? leads : contacts;
  const defaultSendSubject =
    campaign.message_subject.trim() || `${campaign.name} update`;
  const emailTemplateOptions = emailAssets.map((asset) => ({
    id: asset.id,
    name: asset.name,
    subject: asset.subject,
    body: asset.body,
  }));

  const activeStage =
    stages.find((stage) => stage.status === "active") ?? null;
  const activeKey = (activeStage?.stage_key ??
    campaign.active_stage_key ??
    null) as CampaignStageKey | null;
  const emailsSent = Number(campaign.emails_sent) || 0;
  const responsesReceived = Number(campaign.responses_received) || 0;
  const responseRate =
    emailsSent > 0 ? Math.round((responsesReceived / emailsSent) * 100) : null;
  const isComplete = campaign.status === "completed";

  return (
    <div className="stack">
      <PageHeader
        eyebrow="Campaigns · Workflow"
        title={campaign.name}
        description={`${activeStage?.name || "Completed"} · ${formatChannels(campaign.channels)} · ${campaign.lead_count ?? 0} linked leads`}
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
        style={{ display: "grid", gridTemplateColumns: "1.15fr 0.85fr", gap: "1rem" }}
      >
        <div className="panel animate-rise" style={{ padding: "1.25rem" }}>
          <div className="row space-between wrap" style={{ marginBottom: "1rem" }}>
            <h2 className="h-display" style={{ margin: 0, fontSize: "1.3rem" }}>
              Stage timeline
            </h2>
            <span className="badge">{campaign.status}</span>
          </div>
          {stages.length === 0 ? (
            <p className="muted">This campaign has no stages.</p>
          ) : (
            <div className="stage-rail">
              {stages.map((stage) => (
                <StageRow key={stage.id} stage={stage} campaignId={campaign.id} />
              ))}
            </div>
          )}
        </div>

        <div className="stack">
          <div
            className="panel animate-rise stagger-1"
            style={{
              padding: "1.1rem 1.25rem",
              display: "grid",
              gridTemplateColumns: "repeat(2, minmax(0, 1fr))",
              gap: "0.85rem",
            }}
          >
            <Metric label="Emails sent" value={String(emailsSent)} />
            <Metric label="Responses" value={String(responsesReceived)} />
            <Metric
              label="Response rate"
              value={responseRate == null ? "—" : `${responseRate}%`}
            />
            <Metric label="Linked leads" value={String(campaign.lead_count ?? 0)} />
          </div>

          <div className="panel animate-rise stagger-2" style={{ padding: "1.25rem" }}>
            <h2 className="h-display" style={{ margin: "0 0 0.5rem", fontSize: "1.2rem" }}>
              Current focus
            </h2>
            <p className="muted" style={{ margin: 0 }}>
              {activeStage?.checklist ||
                (isComplete
                  ? "Campaign concluded. Metrics are frozen for this run."
                  : "Advance the active stage when that step is ready.")}
            </p>
          </div>
        </div>
      </section>

      {(activeKey === "define" || stages.some((s) => s.stage_key === "define" && s.status === "done")) && (
        <section className="panel animate-rise" style={{ padding: "1.25rem" }}>
          <h2 className="h-display" style={{ margin: "0 0 0.5rem", fontSize: "1.25rem" }}>
            1 · Define campaign
          </h2>
          <p className="muted" style={{ margin: "0 0 1rem" }}>
            Set the basics, or pull defaults from a saved campaign template.
          </p>
          <form action={updateCampaignDefinition} className="stack" autoComplete="off">
            <input type="hidden" name="id" value={campaign.id} />
            <div className="form-grid">
              <div className="field">
                <label htmlFor="name">Name</label>
                <input
                  id="name"
                  name="name"
                  defaultValue={campaign.name}
                  required
                  autoComplete="off"
                />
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
                <label htmlFor="start_date">Planned start</label>
                <input
                  id="start_date"
                  name="start_date"
                  type="date"
                  defaultValue={campaign.start_date ?? ""}
                  autoComplete="off"
                />
              </div>
              <div className="field">
                <label htmlFor="end_date">Planned end</label>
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
                Save definition
              </button>
            </div>
          </form>

          {templates.length > 0 && activeKey === "define" ? (
            <form
              action={applyCampaignTemplate}
              className="stack"
              style={{ marginTop: "1.25rem", paddingTop: "1.25rem", borderTop: "1px solid var(--line)" }}
              autoComplete="off"
            >
              <input type="hidden" name="id" value={campaign.id} />
              <input type="hidden" name="keep_name" value="1" />
              <h3 className="h-display" style={{ margin: 0, fontSize: "1.05rem" }}>
                Or apply a campaign template
              </h3>
              <p className="muted" style={{ margin: 0 }}>
                Fills channels, budget, notes, and email copy. Keeps this campaign&apos;s name.
              </p>
              <div className="field">
                <label htmlFor="template_id">Template</label>
                <select id="template_id" name="template_id" required defaultValue="" autoComplete="off">
                  <option value="" disabled>
                    Select template
                  </option>
                  {templates.map((template) => (
                    <option key={template.id} value={template.id}>
                      {template.name} · {formatChannels(template.channels)}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <button className="btn btn-secondary" type="submit">
                  Apply template
                </button>
              </div>
            </form>
          ) : null}
        </section>
      )}

      {(activeKey === "channels_messages" ||
        stages.some((s) => s.stage_key === "channels_messages" && s.status !== "pending")) && (
        <section
          style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "1rem" }}
        >
          <div className="panel animate-rise" style={{ padding: "1.25rem" }}>
            <h2 className="h-display" style={{ margin: "0 0 0.5rem", fontSize: "1.25rem" }}>
              2 · Channels + messages
            </h2>
            <p className="muted" style={{ margin: "0 0 1rem" }}>
              Campaign-wide defaults. Add asset templates on the right as scheduleable
              channel messages.
            </p>
            <form action={updateCampaignChannels} className="stack" autoComplete="off">
              <input type="hidden" name="id" value={campaign.id} />
              <div className="field">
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
              </div>
              <div className="field">
                <label htmlFor="outreach_scheduled_on">Default outreach date</label>
                <input
                  id="outreach_scheduled_on"
                  name="outreach_scheduled_on"
                  type="date"
                  defaultValue={campaign.outreach_scheduled_on ?? ""}
                  autoComplete="off"
                />
              </div>
              <div className="field">
                <label htmlFor="message_subject">Default email subject</label>
                <input
                  id="message_subject"
                  name="message_subject"
                  defaultValue={campaign.message_subject}
                  autoComplete="off"
                />
              </div>
              <div className="field">
                <label htmlFor="message_body">Default email body</label>
                <textarea
                  id="message_body"
                  name="message_body"
                  defaultValue={campaign.message_body}
                  rows={4}
                  autoComplete="off"
                />
              </div>
              <div>
                <button className="btn" type="submit">
                  Save channels &amp; messages
                </button>
              </div>
            </form>
          </div>

          <div className="panel animate-rise stagger-1" style={{ padding: "1.25rem" }}>
            <h2 className="h-display" style={{ margin: "0 0 0.5rem", fontSize: "1.25rem" }}>
              Scheduled outreaches
            </h2>
            <p className="muted" style={{ marginTop: 0 }}>
              Add from the{" "}
              <Link href="/assets">asset library</Link>. Each asset becomes a channel
              message (channel from type, copy from the asset) you can schedule.
            </p>
            {outreaches.length === 0 ? (
              <p className="muted">No scheduled outreaches yet.</p>
            ) : (
              <div className="stack" style={{ gap: "0.85rem", marginBottom: "1rem" }}>
                {outreaches.map((outreach) => (
                  <OutreachEditor
                    key={outreach.id}
                    campaignId={campaign.id}
                    outreach={outreach}
                  />
                ))}
              </div>
            )}
            {availableAssets.length === 0 ? (
              <p className="muted" style={{ marginBottom: 0 }}>
                {outreaches.length > 0 ? (
                  "All library assets are already added. Create another in the library to schedule more."
                ) : (
                  <>
                    No assets yet. <Link href="/assets/new">Create one</Link>.
                  </>
                )}
              </p>
            ) : (
              <form action={addAssetAsScheduledOutreach} className="stack" autoComplete="off">
                <input type="hidden" name="campaign_id" value={campaign.id} />
                <div className="field">
                  <label htmlFor="asset_id">Add asset as outreach</label>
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
                <div className="field">
                  <label htmlFor="scheduled_on">Schedule for</label>
                  <input
                    id="scheduled_on"
                    name="scheduled_on"
                    type="date"
                    defaultValue={campaign.outreach_scheduled_on ?? ""}
                    autoComplete="off"
                  />
                </div>
                <button className="btn btn-secondary" type="submit">
                  Add as scheduled outreach
                </button>
              </form>
            )}
          </div>
        </section>
      )}

      {(activeKey === "begin" ||
        stages.some((s) => s.stage_key === "begin" && s.status === "done")) && (
        <section className="panel animate-rise" style={{ padding: "1.25rem" }}>
          <h2 className="h-display" style={{ margin: "0 0 0.5rem", fontSize: "1.25rem" }}>
            3 · Begin campaign
          </h2>
          <p className="muted" style={{ margin: "0 0 1rem", maxWidth: 720 }}>
            Review the setup, then begin. Beginning marks the campaign active and sets
            start date to today when it was empty.
          </p>
          <ul style={{ margin: "0 0 1rem", paddingLeft: "1.1rem" }}>
            <li>
              Channels: <strong>{formatChannels(campaign.channels)}</strong>
            </li>
            <li>
              Subject:{" "}
              <strong>{campaign.message_subject.trim() || "— not set —"}</strong>
            </li>
            <li>
              Scheduled outreaches:{" "}
              <strong>
                {outreaches.length === 0
                  ? "none"
                  : `${outreaches.length} · ${outreaches
                      .map(
                        (item) =>
                          `${formatAssetType(item.channel)}${
                            item.scheduled_on ? ` ${item.scheduled_on}` : ""
                          }`,
                      )
                      .join(", ")}`}
              </strong>
            </li>
            <li>
              Default outreach date:{" "}
              <strong>{campaign.outreach_scheduled_on || "—"}</strong>
            </li>
            <li>
              Linked leads: <strong>{campaign.lead_count ?? 0}</strong>
            </li>
          </ul>
          {activeKey === "begin" && activeStage ? (
            <form action={advanceCampaignStage} autoComplete="off">
              <input type="hidden" name="campaign_id" value={campaign.id} />
              <input type="hidden" name="stage_id" value={activeStage.id} />
              <button className="btn" type="submit">
                Begin campaign
              </button>
            </form>
          ) : (
            <p className="muted" style={{ margin: 0 }}>
              Campaign has begun ({campaign.start_date || "start date set"}).
            </p>
          )}
        </section>
      )}

      {(activeKey === "track" ||
        activeKey === "conclude" ||
        isComplete ||
        stages.some((s) => s.stage_key === "track" && s.status === "done")) && (
        <>
          <section
            style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "1rem" }}
          >
            <div className="panel animate-rise" style={{ padding: "1.25rem" }}>
              <h2 className="h-display" style={{ margin: "0 0 0.5rem", fontSize: "1.25rem" }}>
                4 · Track progress
              </h2>
              <p className="muted" style={{ margin: "0 0 1rem" }}>
                Log responses as they come in. Sent counts update when you send email.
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
              ) : (
                <p className="muted" style={{ marginTop: "1rem", marginBottom: 0 }}>
                  No responses logged yet.
                </p>
              )}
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
                      <select
                        id="contact_id"
                        name="contact_id"
                        required
                        defaultValue=""
                        autoComplete="off"
                      >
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

          {!isComplete ? (
            <section className="panel animate-rise stagger-3" style={{ padding: "1.25rem" }}>
              <h2 className="h-display" style={{ margin: "0 0 0.5rem", fontSize: "1.25rem" }}>
                Send email
              </h2>
              <p className="muted" style={{ margin: "0 0 1rem", maxWidth: 720 }}>
                Working channel for MVP. Pick an email asset template to prefill subject
                and body. Recipient addresses come from client records.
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
                        <legend
                          className="muted"
                          style={{ marginBottom: "0.5rem", fontSize: "0.9rem" }}
                        >
                          Campaign audience
                        </legend>
                        <div className="stack" style={{ gap: "0.4rem", marginBottom: "1rem" }}>
                          {audienceWithEmail.map((lead) => (
                            <label
                              key={lead.id}
                              style={{
                                display: "flex",
                                gap: "0.55rem",
                                alignItems: "flex-start",
                              }}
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
                    <CampaignEmailFields
                      assets={emailTemplateOptions}
                      defaultSubject={defaultSendSubject}
                      defaultBody={campaign.message_body}
                    />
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
          ) : null}
        </>
      )}

      {(activeKey === "conclude" || isComplete) && (
        <section className="panel animate-rise" style={{ padding: "1.25rem" }}>
          <h2 className="h-display" style={{ margin: "0 0 0.5rem", fontSize: "1.25rem" }}>
            5 · Conclude campaign
          </h2>
          <p className="muted" style={{ margin: "0 0 1rem" }}>
            Overall success metrics for this run.
          </p>
          <div
            style={{
              display: "grid",
              gridTemplateColumns: "repeat(auto-fit, minmax(140px, 1fr))",
              gap: "0.85rem",
              marginBottom: "1.25rem",
            }}
          >
            <Metric label="Communications sent" value={String(emailsSent)} />
            <Metric label="Responses received" value={String(responsesReceived)} />
            <Metric
              label="Response rate"
              value={responseRate == null ? "n/a (nothing sent)" : `${responseRate}%`}
            />
            <Metric label="Linked leads" value={String(campaign.lead_count ?? 0)} />
            <Metric label="Budget" value={`$${Number(campaign.budget).toLocaleString()}`} />
            <Metric
              label="Window"
              value={`${campaign.start_date || "—"} → ${campaign.end_date || "—"}`}
            />
          </div>
          {activeKey === "conclude" && activeStage ? (
            <form action={advanceCampaignStage} autoComplete="off">
              <input type="hidden" name="campaign_id" value={campaign.id} />
              <input type="hidden" name="stage_id" value={activeStage.id} />
              <button className="btn" type="submit">
                Conclude campaign
              </button>
            </form>
          ) : (
            <p className="muted" style={{ margin: 0 }}>
              Campaign concluded.
            </p>
          )}
        </section>
      )}

      <section className="panel animate-rise" style={{ padding: "1.25rem" }}>
        <h2 className="h-display" style={{ margin: "0 0 1rem", fontSize: "1.25rem" }}>
          Save as template
        </h2>
        <p className="muted" style={{ marginTop: 0 }}>
          Keeps channels, budget, notes, and email copy for reuse when defining a new campaign.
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
      </section>
    </div>
  );
}

function StageRow({
  stage,
  campaignId,
}: {
  stage: CampaignStage;
  campaignId: string;
}) {
  return (
    <div key={stage.id} className={`stage-item ${stage.status}`}>
      <span className={`dot ${stage.status}`} />
      <div>
        <strong>{stage.name}</strong>
        <p className="muted" style={{ margin: "0.25rem 0 0", fontSize: "0.9rem" }}>
          {stage.checklist || "No checklist"}
        </p>
      </div>
      <div>
        {stage.status === "active" && stage.stage_key !== "begin" && stage.stage_key !== "conclude" ? (
          <form action={advanceCampaignStage} autoComplete="off">
            <input type="hidden" name="campaign_id" value={campaignId} />
            <input type="hidden" name="stage_id" value={stage.id} />
            <button className="btn" type="submit">
              {stageActionLabel(stage.stage_key)}
            </button>
          </form>
        ) : stage.status === "active" ? (
          <span className="badge">Use panel below</span>
        ) : (
          <span className="badge badge-muted">{stage.status}</span>
        )}
      </div>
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

function OutreachEditor({
  campaignId,
  outreach,
}: {
  campaignId: string;
  outreach: CampaignOutreach;
}) {
  return (
    <div
      style={{
        borderTop: "1px solid var(--line)",
        paddingTop: "0.75rem",
      }}
    >
      <div className="row wrap" style={{ gap: "0.5rem", alignItems: "center", marginBottom: "0.55rem" }}>
        <strong>{outreach.name || outreach.asset_name || "Outreach"}</strong>
        <span className="badge">{formatAssetType(outreach.channel)}</span>
        {outreach.asset_id ? (
          <Link href={`/assets/${outreach.asset_id}`} className="muted" style={{ fontSize: "0.85rem" }}>
            Source asset
          </Link>
        ) : null}
      </div>
      <form action={updateCampaignOutreach} className="stack" autoComplete="off">
        <input type="hidden" name="campaign_id" value={campaignId} />
        <input type="hidden" name="outreach_id" value={outreach.id} />
        <div className="field">
          <label htmlFor={`scheduled_on_${outreach.id}`}>Scheduled</label>
          <input
            id={`scheduled_on_${outreach.id}`}
            name="scheduled_on"
            type="date"
            defaultValue={outreach.scheduled_on ?? ""}
            autoComplete="off"
          />
        </div>
        {outreach.channel === "email" ? (
          <div className="field">
            <label htmlFor={`subject_${outreach.id}`}>Subject</label>
            <input
              id={`subject_${outreach.id}`}
              name="subject"
              defaultValue={outreach.subject}
              autoComplete="off"
            />
          </div>
        ) : (
          <input type="hidden" name="subject" value={outreach.subject} />
        )}
        <div className="field">
          <label htmlFor={`body_${outreach.id}`}>Message</label>
          <textarea
            id={`body_${outreach.id}`}
            name="body"
            defaultValue={outreach.body}
            rows={3}
            autoComplete="off"
          />
        </div>
        <div className="row wrap" style={{ gap: "0.45rem" }}>
          <button className="btn btn-secondary" type="submit">
            Save schedule &amp; copy
          </button>
        </div>
      </form>
      <form action={removeCampaignOutreach} autoComplete="off" style={{ marginTop: "0.4rem" }}>
        <input type="hidden" name="campaign_id" value={campaignId} />
        <input type="hidden" name="outreach_id" value={outreach.id} />
        <button
          className="btn btn-ghost"
          type="submit"
          style={{ padding: "0.25rem 0.55rem", fontSize: "0.82rem" }}
        >
          Remove outreach
        </button>
      </form>
    </div>
  );
}
