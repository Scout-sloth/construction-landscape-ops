import Link from "next/link";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import {
  convertContactToProject,
  createFollowUp,
  createInteraction,
  updateContact,
} from "@/actions/contacts";
import { sendContactEmail } from "@/actions/email";
import { PageHeader } from "@/components/page-header";
import { isEmailConfigured } from "@/lib/email";
import { listClientEmailRepliesForContact } from "@/lib/email/client-mail";
import { listCampaignRepliesForContact } from "@/lib/email/inbound-reply";
import {
  describeEmailInteractions,
  historyWithClientReplies,
} from "@/lib/email/interaction-display";
import {
  getContact,
  listFollowUpsForContact,
  listInteractionsForContact,
} from "@/lib/queries/contacts";
import type {
  CampaignCommunicationReply,
  ClientEmailReply,
  ClientEmailSendSource,
} from "@/lib/types";
import { listTemplates } from "@/lib/queries/projects";
import { formatDate, formatDateTime, localDateTimeInputValue } from "@/lib/format";
import { INTERACTION_TYPES, PIPELINE_STAGES } from "@/lib/types";

function emailStatusMessage(
  email: string | undefined,
  reason: string | undefined,
): string | null {
  if (email === "sent") return "Email sent and logged as an interaction.";
  if (email !== "error") return null;
  switch (reason) {
    case "not_configured":
      return "Email is not configured. Add RESEND_API_KEY and RESEND_FROM to .env.local.";
    case "missing_to":
      return "This client has no email on their record. Add one under Record, then send.";
    case "missing_fields":
      return "Subject and message body are required.";
    default:
      return "Email send failed. With onboarding@resend.dev, send only to your Resend account email.";
  }
}

function sendSourceLabel(source: ClientEmailSendSource | null | undefined): string {
  switch (source) {
    case "project":
      return "Project send";
    case "integrations":
      return "Integrations test";
    case "client":
    default:
      return "Client send";
  }
}

type VisibleEmailReply = {
  id: string;
  from_name: string;
  from_email: string;
  contact_name: string | null;
  subject: string;
  body: string;
  occurred_at: string;
  sourceLabel: string;
  campaignId: string | null;
  senderContactId: string | null;
};

function visibleReplies(
  clientReplies: ClientEmailReply[],
  campaignReplies: CampaignCommunicationReply[],
): VisibleEmailReply[] {
  const rows: VisibleEmailReply[] = [
    ...clientReplies.map((item) => ({
      id: item.id,
      from_name: item.from_name,
      from_email: item.from_email,
      contact_name: item.replier_contact_name ?? null,
      subject: item.subject,
      body: item.body,
      occurred_at: item.occurred_at,
      sourceLabel: sendSourceLabel(item.send_source),
      campaignId: null,
      senderContactId: item.replier_contact_id,
    })),
    ...campaignReplies.map((item) => ({
      id: item.id,
      from_name: item.from_name,
      from_email: item.from_email,
      contact_name: item.contact_name ?? null,
      subject: item.subject,
      body: item.body,
      occurred_at: item.occurred_at,
      sourceLabel: item.campaign_name
        ? `Campaign · ${item.campaign_name}`
        : "Campaign reply",
      campaignId: item.campaign_id,
      senderContactId: item.contact_id,
    })),
  ];
  return rows.sort(
    (a, b) => new Date(b.occurred_at).getTime() - new Date(a.occurred_at).getTime(),
  );
}

export default async function ContactPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ email?: string; reason?: string }>;
}) {
  const { id } = await params;
  const query = await searchParams;
  return (
    <Suspense fallback={<p className="muted">Loading contact…</p>}>
      <ContactDetail id={id} email={query.email} reason={query.reason} />
    </Suspense>
  );
}

async function ContactDetail({
  id,
  email,
  reason,
}: {
  id: string;
  email?: string;
  reason?: string;
}) {
  await connection();
  const [contact, followUps, interactions, templates] = await Promise.all([
    getContact(id),
    listFollowUpsForContact(id),
    listInteractionsForContact(id),
    listTemplates(),
  ]);
  if (!contact) notFound();
  let emailReplies: ClientEmailReply[] = [];
  let campaignReplies: CampaignCommunicationReply[] = [];
  let emailRepliesUnavailable = false;
  try {
    emailReplies = await listClientEmailRepliesForContact(id);
  } catch (error) {
    emailRepliesUnavailable = true;
    const message = error instanceof Error ? error.message : "query_failed";
    console.error("[crm] client email replies unavailable:", message);
  }
  try {
    campaignReplies = await listCampaignRepliesForContact(id);
  } catch (error) {
    emailRepliesUnavailable = true;
    const message = error instanceof Error ? error.message : "query_failed";
    console.error("[crm] campaign email replies unavailable:", message);
  }
  const visibleEmailReplies = visibleReplies(emailReplies, campaignReplies);
  const history = historyWithClientReplies(
    interactions,
    emailReplies,
    campaignReplies,
  );
  let emailDisplays = new Map<
    string,
    { sender: string; subject: string; body: string }
  >();
  try {
    emailDisplays = await describeEmailInteractions(history);
  } catch (error) {
    const message = error instanceof Error ? error.message : "display_failed";
    console.error("[crm] email interaction display unavailable:", message);
  }
  const defaultOccurredAt = localDateTimeInputValue();
  const emailConfigured = isEmailConfigured();
  const statusMessage = emailStatusMessage(email, reason);

  return (
    <div className="stack">
      <PageHeader
        eyebrow="CRM · Contact"
        title={contact.name}
        description={`${contact.company || "No address"} · ${contact.status} · ${contact.pipeline_stage}`}
        actions={
          <Link className="btn btn-secondary" href="/crm">
            Back to clients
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
        style={{ display: "grid", gridTemplateColumns: "1.1fr 0.9fr", gap: "1rem" }}
      >
        <div className="panel animate-rise" style={{ padding: "1.25rem" }}>
          <h2 className="h-display" style={{ margin: "0 0 1rem", fontSize: "1.25rem" }}>
            Record
          </h2>
          <form action={updateContact} className="stack" autoComplete="off">
            <input type="hidden" name="id" value={contact.id} />
            <div className="form-grid">
              <div className="field">
                <label htmlFor="name">Name</label>
                <input id="name" name="name" defaultValue={contact.name} required autoComplete="off" />
              </div>
              <div className="field">
                <label htmlFor="company">Address</label>
                <input id="company" name="company" defaultValue={contact.company} autoComplete="off" />
              </div>
              <div className="field">
                <label htmlFor="email">Email</label>
                <input id="email" name="email" type="email" defaultValue={contact.email} autoComplete="off" />
              </div>
              <div className="field">
                <label htmlFor="phone">Phone</label>
                <input id="phone" name="phone" defaultValue={contact.phone} autoComplete="off" />
              </div>
              <div className="field">
                <label htmlFor="status">Status</label>
                <select id="status" name="status" defaultValue={contact.status} autoComplete="off">
                  <option value="prospect">Prospect</option>
                  <option value="client">Client</option>
                  <option value="inactive">Inactive</option>
                </select>
              </div>
              <div className="field">
                <label htmlFor="pipeline_stage">Pipeline</label>
                <select
                  id="pipeline_stage"
                  name="pipeline_stage"
                  defaultValue={contact.pipeline_stage}
                  autoComplete="off"
                >
                  {PIPELINE_STAGES.map((stage) => (
                    <option key={stage.id} value={stage.id}>
                      {stage.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>
            <div className="field">
              <label htmlFor="notes">Notes</label>
              <textarea id="notes" name="notes" defaultValue={contact.notes} autoComplete="off" />
            </div>
            <div>
              <button className="btn" type="submit">
                Save changes
              </button>
            </div>
          </form>
        </div>

        <div className="stack">
          <div className="panel animate-rise stagger-1" style={{ padding: "1.25rem" }}>
            <h2 className="h-display" style={{ margin: "0 0 1rem", fontSize: "1.25rem" }}>
              Convert to project
            </h2>
            <form action={convertContactToProject} className="stack" autoComplete="off">
              <input type="hidden" name="contact_id" value={contact.id} />
              <div className="field">
                <label htmlFor="project_name">Project name</label>
                <input
                  id="project_name"
                  name="name"
                  defaultValue={`${contact.company || contact.name} job`}
                  autoComplete="off"
                />
              </div>
              <div className="field">
                <label htmlFor="address">Job address</label>
                <input id="address" name="address" placeholder="123 Oak Lane" autoComplete="off" />
              </div>
              <div className="field">
                <label htmlFor="template_id">Lifecycle template</label>
                <select id="template_id" name="template_id" required defaultValue="" autoComplete="off">
                  <option value="" disabled>
                    Select template
                  </option>
                  {templates.map((template) => (
                    <option key={template.id} value={template.id}>
                      {template.name} ({template.trade})
                    </option>
                  ))}
                </select>
              </div>
              <div className="field">
                <label htmlFor="project_scope">Project scope / details</label>
                <textarea
                  id="project_scope"
                  name="notes"
                  placeholder="Work included, materials, site constraints, client preferences"
                  defaultValue={contact.notes}
                  autoComplete="off"
                />
              </div>
              <button className="btn" type="submit">
                Create project
              </button>
            </form>
          </div>

          <div className="panel animate-rise stagger-2" style={{ padding: "1.25rem" }}>
            <h2 className="h-display" style={{ margin: "0 0 1rem", fontSize: "1.25rem" }}>
              Follow-ups
            </h2>
            <form action={createFollowUp} className="stack" style={{ marginBottom: "1rem" }} autoComplete="off">
              <input type="hidden" name="contact_id" value={contact.id} />
              <div className="field">
                <label htmlFor="title">Next action</label>
                <input id="title" name="title" placeholder="Call about estimate" required autoComplete="off" />
              </div>
              <div className="field">
                <label htmlFor="due_at">Due</label>
                <input id="due_at" name="due_at" type="date" autoComplete="off" />
              </div>
              <button className="btn btn-secondary" type="submit">
                Add follow-up
              </button>
            </form>
            {followUps.length === 0 ? (
              <p className="muted">No follow-ups yet.</p>
            ) : (
              <ul style={{ margin: 0, paddingLeft: "1.1rem" }}>
                {followUps.map((item) => {
                  const isOpen = item.status === "open";
                  return (
                    <li key={item.id} style={{ marginBottom: "0.55rem" }}>
                      <strong>{item.title}</strong>{" "}
                      <span className={isOpen ? "badge" : "badge badge-muted"}>
                        {isOpen ? "open" : "done"}
                      </span>
                      {item.due_at ? (
                        <span className="muted"> · due {formatDate(item.due_at)}</span>
                      ) : null}
                    </li>
                  );
                })}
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
          Recipient is always this client&apos;s record email — it cannot be typed freely.
        </p>
        {emailConfigured ? (
          contact.email.trim() ? (
            <form action={sendContactEmail} className="stack" autoComplete="off">
              <input type="hidden" name="contact_id" value={contact.id} />
              <div className="form-grid">
                <div className="field">
                  <label htmlFor="email_to">To (from client record)</label>
                  <input
                    id="email_to"
                    type="email"
                    defaultValue={contact.email}
                    readOnly
                    autoComplete="off"
                  />
                </div>
                <div className="field">
                  <label htmlFor="email_subject">Subject</label>
                  <input
                    id="email_subject"
                    name="subject"
                    defaultValue={`Follow-up · ${contact.name}`}
                    required
                    autoComplete="off"
                  />
                </div>
                <div className="field" style={{ gridColumn: "1 / -1" }}>
                  <label htmlFor="email_body">Message</label>
                  <textarea
                    id="email_body"
                    name="body"
                    placeholder="Short note to the client"
                    required
                    rows={4}
                    autoComplete="off"
                  />
                </div>
              </div>
              <div>
                <button className="btn" type="submit">
                  Send email
                </button>
              </div>
            </form>
          ) : (
            <p className="muted" style={{ margin: 0 }}>
              Add an email on this client&apos;s Record above before sending.
            </p>
          )
        ) : (
          <p className="muted" style={{ margin: 0 }}>
            Configure <code>RESEND_API_KEY</code> and <code>RESEND_FROM</code> in{" "}
            <code>.env.local</code>, then restart the dev server.
          </p>
        )}
      </section>

      <section className="panel animate-rise stagger-3" style={{ padding: "1.25rem" }}>
        <h2 className="h-display" style={{ margin: "0 0 0.5rem", fontSize: "1.25rem" }}>
          Email replies
        </h2>
        <p className="muted" style={{ margin: "0 0 1rem", maxWidth: 720 }}>
          Campaign replies and replies to emails sent from this client, a linked
          project, or Integrations appear here. The full reply text is stored and
          shown below. The From sender is matched or added as a client.
        </p>
        {emailRepliesUnavailable && visibleEmailReplies.length === 0 ? (
          <p className="muted" style={{ margin: 0 }}>
            Email replies could not be loaded. The rest of this client page is
            still available.
          </p>
        ) : visibleEmailReplies.length === 0 ? (
          <p className="muted" style={{ margin: 0 }}>
            No inbound replies yet.
          </p>
        ) : (
          <ul className="reply-list">
            {visibleEmailReplies.map((item) => (
              <li key={item.id} className="reply-item">
                <div className="row space-between wrap" style={{ gap: "0.5rem" }}>
                  <div>
                    <strong>
                      {item.from_name || item.contact_name || item.from_email}
                    </strong>
                    <span className="muted" style={{ marginLeft: "0.4rem", fontSize: "0.85rem" }}>
                      {item.from_email}
                    </span>
                  </div>
                  <span className="muted" style={{ fontSize: "0.85rem" }}>
                    {formatDateTime(item.occurred_at)}
                    {" · "}
                    {item.sourceLabel}
                  </span>
                </div>
                {item.subject ? (
                  <div style={{ fontWeight: 600, marginTop: "0.25rem" }}>{item.subject}</div>
                ) : null}
                {item.body ? (
                  <p className="muted" style={{ margin: "0.35rem 0 0", whiteSpace: "pre-wrap" }}>
                    {item.body}
                  </p>
                ) : null}
                {item.campaignId ? (
                  <div style={{ marginTop: "0.4rem" }}>
                    <Link
                      href={`/campaigns/${item.campaignId}`}
                      className="muted"
                      style={{ fontSize: "0.85rem" }}
                    >
                      Open campaign
                    </Link>
                  </div>
                ) : null}
                {item.senderContactId &&
                item.senderContactId !== contact.id ? (
                  <div style={{ marginTop: "0.4rem" }}>
                    <Link
                      href={`/crm/${item.senderContactId}`}
                      className="muted"
                      style={{ fontSize: "0.85rem" }}
                    >
                      Open sender in Clients
                    </Link>
                  </div>
                ) : null}
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="panel animate-rise stagger-3" style={{ padding: "1.25rem" }}>
        <h2 className="h-display" style={{ margin: "0 0 1rem", fontSize: "1.25rem" }}>
          Interaction history
        </h2>
        <form action={createInteraction} className="stack" style={{ marginBottom: "1.25rem" }} autoComplete="off">
          <input type="hidden" name="contact_id" value={contact.id} />
          <div className="form-grid">
            <div className="field">
              <label htmlFor="interaction_type">Type</label>
              <select id="interaction_type" name="type" defaultValue="call" required autoComplete="off">
                {INTERACTION_TYPES.map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.label}
                  </option>
                ))}
              </select>
            </div>
            <div className="field">
              <label htmlFor="occurred_at">When</label>
              <input
                id="occurred_at"
                name="occurred_at"
                type="datetime-local"
                defaultValue={defaultOccurredAt}
                required
                autoComplete="off"
              />
            </div>
            <div className="field" style={{ gridColumn: "1 / -1" }}>
              <label htmlFor="summary">Summary</label>
              <textarea
                id="summary"
                name="summary"
                placeholder="What was discussed or decided"
                required
                autoComplete="off"
              />
            </div>
          </div>
          <div>
            <button className="btn btn-secondary" type="submit">
              Log interaction
            </button>
          </div>
        </form>
        {history.length === 0 ? (
          <p className="muted">No interactions logged yet.</p>
        ) : (
          <ul style={{ margin: 0, paddingLeft: "1.1rem" }}>
            {history.map((item) => {
              const emailDisplay = emailDisplays.get(item.id);
              return (
                <li key={item.id} style={{ marginBottom: "0.75rem" }}>
                  <strong>
                    {INTERACTION_TYPES.find((entry) => entry.id === item.type)?.label ??
                      item.type}
                  </strong>{" "}
                  <span className="badge badge-muted">{formatDateTime(item.occurred_at)}</span>
                  {emailDisplay ? (
                    <div className="interaction-email-line">
                      <p style={{ margin: 0 }}>
                        <strong>{emailDisplay.sender}</strong>
                        <span className="muted"> · </span>
                        {emailDisplay.subject}
                      </p>
                      {emailDisplay.body ? (
                        <p className="interaction-email-body">
                          {emailDisplay.body}
                        </p>
                      ) : null}
                    </div>
                  ) : (
                    <p style={{ margin: "0.3rem 0 0" }}>{item.summary}</p>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </div>
  );
}
