import { connection } from "next/server";
import { Suspense } from "react";
import { sendTestEmail } from "@/actions/email";
import { PageHeader } from "@/components/page-header";
import { isEmailConfigured } from "@/lib/email";
import { listContacts } from "@/lib/queries/contacts";
import { listIntegrations } from "@/lib/queries/integrations";

function emailStatusMessage(
  email: string | undefined,
  reason: string | undefined,
): string | null {
  if (email === "sent") {
    return "Admin test email sent to the selected client's record address.";
  }
  if (email !== "error") return null;
  switch (reason) {
    case "not_configured":
      return "Email is not configured. Add RESEND_API_KEY and RESEND_FROM to .env.local.";
    case "missing_clients":
      return "Pick a client from CRM. The To address always comes from that record.";
    case "missing_to":
      return "That client has no email on their record. Add one in CRM first.";
    default:
      return "Test send failed. With onboarding@resend.dev, send only to your Resend account email.";
  }
}

export default async function IntegrationsPage({
  searchParams,
}: {
  searchParams: Promise<{ email?: string; reason?: string }>;
}) {
  const query = await searchParams;
  return (
    <Suspense fallback={<p className="muted">Loading integrations…</p>}>
      <IntegrationsContent email={query.email} reason={query.reason} />
    </Suspense>
  );
}

async function IntegrationsContent({
  email,
  reason,
}: {
  email?: string;
  reason?: string;
}) {
  await connection();
  const [integrations, contacts] = await Promise.all([
    listIntegrations(),
    listContacts(),
  ]);
  const emailConfigured = isEmailConfigured();
  const statusMessage = emailStatusMessage(email, reason);
  const clientsWithEmail = contacts.filter((contact) => contact.email.trim());

  return (
    <div className="stack">
      <PageHeader
        eyebrow="Integrations"
        title="Connectors"
        description="Email is live via Resend when local env keys are set. SMS and SharePoint remain stubs."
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
        className="animate-rise responsive-3"
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(3, minmax(0, 1fr))",
          gap: "1rem",
        }}
      >
        {integrations.map((item, index) => {
          const isEmail = item.key === "email";
          const live = isEmail && emailConfigured;
          return (
            <article
              key={item.id}
              className={`panel stagger-${index + 1}`}
              style={{ padding: "1.35rem", animation: "rise-in 0.55s ease-out both" }}
            >
              <p className="eyebrow">{item.key}</p>
              <h2 className="h-display" style={{ margin: "0.4rem 0", fontSize: "1.45rem" }}>
                {item.name}
              </h2>
              <p className="muted" style={{ minHeight: "3.2rem" }}>
                {isEmail
                  ? live
                    ? "Resend outbound is live from .env.local. For reply ingest, set RESEND_INBOUND_DOMAIN + RESEND_WEBHOOK_SECRET (signing secret from the Resend webhook details page) and point email.received at /api/webhooks/resend. Client, project, and Integrations sends then use the same plus-address Reply-To as campaign mail."
                    : "Set RESEND_API_KEY and RESEND_FROM in .env.local to enable outbound email. Optional inbound: RESEND_INBOUND_DOMAIN and RESEND_WEBHOOK_SECRET."
                  : item.description}
              </p>
              <div className="row space-between wrap" style={{ marginTop: "1.1rem" }}>
                <span className={live ? "badge" : "badge badge-warn"}>
                  {live ? "Configured" : "Coming later"}
                </span>
                <button className="btn btn-secondary" type="button" disabled>
                  {live ? "Connected" : "Connect"}
                </button>
              </div>
            </article>
          );
        })}
      </section>

      <section className="panel animate-rise stagger-3" style={{ padding: "1.25rem" }}>
        <h2 className="h-display" style={{ margin: "0 0 0.5rem", fontSize: "1.25rem" }}>
          Admin test email
        </h2>
        <p className="muted" style={{ margin: "0 0 1rem", maxWidth: 720 }}>
          Admin only: pick a CRM client. The To address is always that client&apos;s record
          email — free-typed recipients are not allowed. With{" "}
          <code>onboarding@resend.dev</code>, Resend only delivers to your Resend account
          email, so the selected client must use that address for a successful test.
        </p>
        {emailConfigured ? (
          clientsWithEmail.length === 0 ? (
            <p className="muted" style={{ margin: 0 }}>
              No clients with an email on file. Add a client email in CRM first.
            </p>
          ) : (
            <form action={sendTestEmail} className="stack" autoComplete="off">
              <div className="form-grid">
                <div className="field">
                  <label htmlFor="test_contact_id">Client (recipient from record)</label>
                  <select
                    id="test_contact_id"
                    name="contact_id"
                    required
                    defaultValue=""
                    autoComplete="off"
                  >
                    <option value="" disabled>
                      Select client
                    </option>
                    {clientsWithEmail.map((contact) => (
                      <option key={contact.id} value={contact.id}>
                        {contact.name} · {contact.email}
                        {contact.company ? ` · ${contact.company}` : ""}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="field">
                  <label htmlFor="test_subject">Subject</label>
                  <input
                    id="test_subject"
                    name="subject"
                    defaultValue="Plotline admin test email"
                    autoComplete="off"
                  />
                </div>
                <div className="field" style={{ gridColumn: "1 / -1" }}>
                  <label htmlFor="test_body">Message</label>
                  <textarea
                    id="test_body"
                    name="body"
                    defaultValue="This is an admin test message from Plotline Integrations."
                    rows={3}
                    autoComplete="off"
                  />
                </div>
              </div>
              <div>
                <button className="btn" type="submit">
                  Send admin test
                </button>
              </div>
            </form>
          )
        ) : (
          <p className="muted" style={{ margin: 0, maxWidth: 720 }}>
            Copy <code>.env.example</code> to <code>.env.local</code>, set Resend keys, and
            restart <code>npm run dev</code>. Keys are never committed.
          </p>
        )}
      </section>
    </div>
  );
}
