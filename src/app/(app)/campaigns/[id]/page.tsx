import Link from "next/link";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import {
  addCampaignCommunication,
  addCampaignRecipientGroup,
  addCampaignSavedAudience,
  advanceCampaignStage,
  deleteCampaign,
  logCampaignCommunicationReply,
  removeCampaignCommunication,
  removeCampaignRecipientGroup,
  sendCampaignAdHocCommunication,
  updateCampaign,
  updateCampaignCommunication,
} from "@/actions/campaigns";
import { ConfirmSubmitButton } from "@/components/confirm-submit-button";
import { PageHeader } from "@/components/page-header";
import {
  isCampaignAdHocSendAllowed,
  isCampaignAudienceLocked,
  isCampaignCommunicationsEditable,
  isCampaignCommunicationsLocked,
  isCampaignEndDateLocked,
  isCampaignIdentityLocked,
} from "@/lib/campaign-lifecycle";
import { isEmailConfigured } from "@/lib/email";
import {
  dateInputValue,
  formatDate,
  formatDateTime,
  localDateTimeInputValue,
} from "@/lib/format";
import { listAssets } from "@/lib/queries/assets";
import { listAudiences } from "@/lib/queries/audiences";
import {
  getCampaign,
  listCampaignCommunicationReplies,
  listCampaignCommunications,
  listCampaignRecipientGroups,
  listCampaignStages,
} from "@/lib/queries/campaigns";
import {
  CAMPAIGN_CHANNEL_OPTIONS,
  type CampaignCommunication,
  type CampaignCommunicationReply,
  formatCampaignChannel,
  formatCampaignCommunicationIntent,
  formatCampaignSendStatus,
  formatCampaignStatus,
  formatAudienceIntegrationStatus,
  formatAudienceSourceKind,
} from "@/lib/types";

function stageErrorMessage(reason: string | undefined): string | null {
  switch (reason) {
    case "missing_name":
      return "Add a campaign name in Campaign details, then Complete Define.";
    case "missing_dates":
      return "Set proposed start and end dates in Campaign details (and Save), then Complete Define.";
    case "missing_end_date":
      return "Set an end date in Campaign details (Proposed end) and Save before ending In flight.";
    case "not_active":
      return "Only the active stage can be completed. Refresh and try the current stage.";
    case "closeout_open":
      return "Closeout & monitoring stays open for response monitoring.";
    default:
      return null;
  }
}

function commErrorMessage(reason: string | undefined): string | null {
  switch (reason) {
    case "not_ready":
      return "Scheduled communications can be attached after Define is complete, while Audience & communications is active.";
    case "locked":
      return "Communications are locked after leaving In flight.";
    default:
      return reason
        ? "Could not update the scheduled communication. Refresh and try again."
        : null;
  }
}

function saveErrorMessage(reason: string | undefined): string | null {
  switch (reason) {
    case "end_before_start":
      return "End date must be on or after the start date. Adjust the dates and Save again.";
    case "invalid_date":
      return "One of the dates is invalid. Use YYYY-MM-DD values and Save again.";
    case "missing_dates":
      return "Proposed start and end dates are required.";
    default:
      return null;
  }
}

function adHocMessage(
  adhoc: string | undefined,
  reason: string | undefined,
): { kind: "ok" | "warn"; text: string } | null {
  if (adhoc === "sent") {
    return { kind: "ok", text: "Ad hoc email sent via Resend." };
  }
  if (adhoc !== "error") return null;
  switch (reason) {
    case "not_in_flight":
      return {
        kind: "warn",
        text: "Ad hoc send is only available while the campaign is In flight.",
      };
    case "not_ad_hoc":
      return {
        kind: "warn",
        text: "That communication is scheduled, not ad hoc. Use Ad hoc send below.",
      };
    case "missing_fields":
      return {
        kind: "warn",
        text: "Subject and body are required for an ad hoc send.",
      };
    case "placeholder":
      return {
        kind: "warn",
        text: "Ad hoc message saved, but recipient groups are still placeholders — no CRM emails to deliver yet. Real audience sourcing will unlock Resend delivery.",
      };
    case "not_configured":
      return {
        kind: "warn",
        text: "Ad hoc message saved, but email is not configured. Add RESEND_API_KEY and RESEND_FROM to .env.local.",
      };
    case "partial":
      return {
        kind: "warn",
        text: "Ad hoc send partially completed. Check send status on the communication row.",
      };
    case "send_failed":
      return {
        kind: "warn",
        text: "Ad hoc send failed. With onboarding@resend.dev, send only to your Resend account email.",
      };
    default:
      return {
        kind: "warn",
        text: "Ad hoc send could not complete. See the communication send status.",
      };
  }
}

function replyMessage(
  reply: string | undefined,
  reason: string | undefined,
): { kind: "ok" | "warn"; text: string } | null {
  if (reply === "logged") {
    return {
      kind: "ok",
      text: "Reply logged under the communication. Replier was added or matched in Clients.",
    };
  }
  if (reply !== "error") return null;
  switch (reason) {
    case "not_monitoring":
      return {
        kind: "warn",
        text: "Log reply is available while the campaign is In flight or in Closeout & monitoring.",
      };
    case "missing_email":
      return {
        kind: "warn",
        text: "From email is required to log a reply.",
      };
    case "invalid_email":
      return {
        kind: "warn",
        text: "Enter a valid from email for the reply.",
      };
    case "communication_not_found":
      return {
        kind: "warn",
        text: "That communication was not found on this campaign.",
      };
    case "campaign_mismatch":
      return {
        kind: "warn",
        text: "The reply does not match this campaign.",
      };
    default:
      return {
        kind: "warn",
        text: "Could not log the reply. Check the form and try again.",
      };
  }
}

function CommunicationReplyPanel({
  campaignId,
  communication,
  replies,
  defaultOpen,
}: {
  campaignId: string;
  communication: CampaignCommunication;
  replies: CampaignCommunicationReply[];
  defaultOpen?: boolean;
}) {
  const defaultOccurredAt = localDateTimeInputValue();
  return (
    <details className="reply-panel" open={defaultOpen || replies.length > 0}>
      <summary className="reply-panel-summary">
        <span>
          <strong>{communication.name || "Untitled"}</strong>
          <span className="muted" style={{ marginLeft: "0.5rem", fontSize: "0.88rem" }}>
            {formatCampaignCommunicationIntent(communication.intent)}
            {communication.subject ? ` · ${communication.subject}` : ""}
          </span>
        </span>
        <span className="badge">
          {replies.length} {replies.length === 1 ? "reply" : "replies"}
        </span>
      </summary>

      <div className="reply-panel-body stack" style={{ gap: "0.85rem" }}>
        {replies.length === 0 ? (
          <p className="muted" style={{ margin: 0 }}>
            No replies logged yet.
          </p>
        ) : (
          <ul className="reply-list">
            {replies.map((item) => (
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
                    {item.source === "webhook" ? "Webhook" : "Manual"}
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
                {item.contact_id ? (
                  <div style={{ marginTop: "0.4rem" }}>
                    <Link href={`/crm/${item.contact_id}`} className="muted" style={{ fontSize: "0.85rem" }}>
                      Open in Clients
                    </Link>
                  </div>
                ) : null}
              </li>
            ))}
          </ul>
        )}

        <form
          action={logCampaignCommunicationReply}
          className="stack reply-log-form"
          autoComplete="off"
        >
          <input type="hidden" name="campaign_id" value={campaignId} />
          <input type="hidden" name="communication_id" value={communication.id} />
          <h3 style={{ margin: 0, fontSize: "0.98rem" }}>Log reply</h3>
          <p className="muted" style={{ margin: 0, fontSize: "0.85rem" }}>
            Manual fallback when Resend inbound is not configured. Creates or matches
            a CRM client by email. With RESEND_INBOUND_DOMAIN, campaign sends use a
            Reply-To that routes replies into this communication automatically.
          </p>
          <div className="form-grid">
            <div className="field">
              <label htmlFor={`from_email_${communication.id}`}>From email</label>
              <input
                id={`from_email_${communication.id}`}
                name="from_email"
                type="email"
                required
                placeholder="replier@example.com"
                autoComplete="off"
              />
            </div>
            <div className="field">
              <label htmlFor={`from_name_${communication.id}`}>From name</label>
              <input
                id={`from_name_${communication.id}`}
                name="from_name"
                type="text"
                placeholder="Optional"
                autoComplete="off"
              />
            </div>
            <div className="field">
              <label htmlFor={`reply_subject_${communication.id}`}>Subject</label>
              <input
                id={`reply_subject_${communication.id}`}
                name="subject"
                type="text"
                placeholder="Re: …"
                autoComplete="off"
              />
            </div>
            <div className="field">
              <label htmlFor={`occurred_at_${communication.id}`}>Received</label>
              <input
                id={`occurred_at_${communication.id}`}
                name="occurred_at"
                type="datetime-local"
                defaultValue={defaultOccurredAt}
                autoComplete="off"
              />
            </div>
            <div className="field" style={{ gridColumn: "1 / -1" }}>
              <label htmlFor={`reply_body_${communication.id}`}>Message</label>
              <textarea
                id={`reply_body_${communication.id}`}
                name="body"
                rows={3}
                placeholder="Reply body"
                autoComplete="off"
              />
            </div>
          </div>
          <div>
            <button className="btn btn-secondary" type="submit">
              Log reply
            </button>
          </div>
        </form>
      </div>
    </details>
  );
}

export default function CampaignDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{
    stage?: string;
    save?: string;
    comm?: string;
    adhoc?: string;
    reply?: string;
    reason?: string;
  }>;
}) {
  return (
    <Suspense fallback={<p className="muted">Loading campaign…</p>}>
      <CampaignDetail params={params} searchParams={searchParams} />
    </Suspense>
  );
}

async function CampaignDetail({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{
    stage?: string;
    save?: string;
    comm?: string;
    adhoc?: string;
    reply?: string;
    reason?: string;
  }>;
}) {
  const { id } = await params;
  const query = await searchParams;
  await connection();
  const [
    campaign,
    stages,
    communications,
    recipientGroups,
    emailAssets,
    replies,
    savedAudiences,
  ] = await Promise.all([
    getCampaign(id),
    listCampaignStages(id),
    listCampaignCommunications(id),
    listCampaignRecipientGroups(id),
    listAssets("email"),
    listCampaignCommunicationReplies(id),
    listAudiences(),
  ]);
  if (!campaign) notFound();

  const identityLocked = isCampaignIdentityLocked(stages);
  const audienceLocked = isCampaignAudienceLocked(stages);
  const communicationsLocked = isCampaignCommunicationsLocked(stages);
  const endLocked = isCampaignEndDateLocked(stages);
  const activeKey = stages.find((s) => s.status === "active")?.stage_key;
  const communicationsEditable = isCampaignCommunicationsEditable(stages);
  const adHocAllowed = isCampaignAdHocSendAllowed(stages);
  const emailReady = isEmailConfigured();
  function groupResolvesEmails(group: (typeof recipientGroups)[number]) {
    if (group.source_kind === "placeholder") return false;
    if (group.source_kind !== "audience") return false;
    if (group.audience_source_kind === "integration") return false;
    return true;
  }
  const groupsArePlaceholder =
    recipientGroups.length === 0 ||
    !recipientGroups.some(groupResolvesEmails);
  const attachedAudienceIds = new Set(
    recipientGroups
      .map((group) => group.audience_id)
      .filter((value): value is string => Boolean(value)),
  );
  const audiencesAvailableToAttach = savedAudiences.filter(
    (audience) => !attachedAudienceIds.has(audience.id),
  );
  const scheduledCommunications = communications.filter(
    (item) => (item.intent || "scheduled") !== "ad_hoc",
  );
  const adHocCommunications = communications.filter(
    (item) => item.intent === "ad_hoc",
  );
  const repliesByCommunication = new Map<string, CampaignCommunicationReply[]>();
  for (const reply of replies) {
    const list = repliesByCommunication.get(reply.communication_id) ?? [];
    list.push(reply);
    repliesByCommunication.set(reply.communication_id, list);
  }
  const dateRangeLabel =
    campaign.start_date || campaign.end_date
      ? `${formatDate(campaign.start_date) || "—"} → ${formatDate(campaign.end_date) || "—"}`
      : "No date range yet";
  const stageError =
    query.stage === "error" ? stageErrorMessage(query.reason) : null;
  const saveError =
    query.save === "error" ? saveErrorMessage(query.reason) : null;
  const commError =
    query.comm === "error" ? commErrorMessage(query.reason) : null;
  const adhocNotice = adHocMessage(query.adhoc, query.reason);
  const replyNotice = replyMessage(query.reply, query.reason);
  const bannerError = saveError || stageError || commError;

  return (
    <div className="stack">
      <PageHeader
        eyebrow={`Campaigns · ${formatCampaignStatus(campaign.status)}`}
        title={campaign.name}
        description={`${dateRangeLabel}. Stage: ${campaign.active_stage || "Queued"}.`}
        actions={
          <Link className="btn btn-secondary" href="/campaigns">
            All campaigns
          </Link>
        }
      />

      {bannerError ? (
        <p className="badge badge-warn" role="alert" style={{ alignSelf: "flex-start" }}>
          {bannerError}
        </p>
      ) : null}

      {adhocNotice ? (
        <p
          className={adhocNotice.kind === "ok" ? "badge badge-live" : "badge badge-warn"}
          role="status"
          style={{ alignSelf: "flex-start" }}
        >
          {adhocNotice.text}
        </p>
      ) : null}

      {replyNotice ? (
        <p
          className={replyNotice.kind === "ok" ? "badge badge-live" : "badge badge-warn"}
          role="status"
          style={{ alignSelf: "flex-start" }}
        >
          {replyNotice.text}
        </p>
      ) : null}

      {identityLocked || audienceLocked || communicationsLocked || endLocked ? (
        <div className="lock-banner animate-rise" role="status">
          <strong>Stage locks</strong>
          <span className="muted">
            {identityLocked
              ? " Name and proposed start are locked after Audience & communications."
              : ""}
            {audienceLocked
              ? " Recipient groups are locked after Audience & communications."
              : ""}
            {communicationsLocked
              ? " Communications are locked after leaving In flight."
              : audienceLocked
                ? " Communications stay editable through In flight."
                : ""}
            {endLocked
              ? " End date is locked in Closeout & monitoring."
              : ""}
            {" Notes stay editable in every stage. Closeout stays open for response monitoring."}
          </span>
        </div>
      ) : null}

      <section
        style={{ display: "grid", gridTemplateColumns: "1.2fr 0.8fr", gap: "1rem" }}
      >
        <div className="panel animate-rise" style={{ padding: "1.25rem" }}>
          <div className="row space-between wrap" style={{ marginBottom: "1rem" }}>
            <h2 className="h-display" style={{ margin: 0, fontSize: "1.3rem" }}>
              Stage timeline
            </h2>
            <span className="badge">{formatCampaignStatus(campaign.status)}</span>
          </div>
          {stages.length === 0 ? (
            <p className="muted">This campaign has no stages.</p>
          ) : (
            <div className="stage-rail">
              {stages.map((stage) => (
                <div key={stage.id} className={`stage-item ${stage.status}`}>
                  <span className={`dot ${stage.status}`} />
                  <div>
                    <strong>{stage.name}</strong>
                    <p className="muted" style={{ margin: "0.25rem 0 0", fontSize: "0.9rem" }}>
                      {stage.checklist || "No checklist"}
                    </p>
                  </div>
                  <div>
                    {stage.status === "active" && stage.stage_key !== "closeout" ? (
                      <form action={advanceCampaignStage} autoComplete="off">
                        <input type="hidden" name="campaign_id" value={campaign.id} />
                        <input type="hidden" name="stage_id" value={stage.id} />
                        <button className="btn" type="submit">
                          {stage.stage_key === "in_flight"
                            ? "End scheduled activities"
                            : "Complete"}
                        </button>
                      </form>
                    ) : stage.stage_key === "closeout" && stage.status === "active" ? (
                      <span className="badge badge-live">open</span>
                    ) : (
                      <span className="badge badge-muted">{stage.status}</span>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="panel animate-rise stagger-1" style={{ padding: "1.25rem" }}>
          <h2 className="h-display" style={{ margin: "0 0 1rem", fontSize: "1.2rem" }}>
            Campaign details
          </h2>
          <form action={updateCampaign} className="stack" autoComplete="off">
            <input type="hidden" name="id" value={campaign.id} />
            {identityLocked ? (
              <>
                <input type="hidden" name="name" value={campaign.name} />
                <input
                  type="hidden"
                  name="start_date"
                  value={dateInputValue(campaign.start_date)}
                />
              </>
            ) : null}
            {endLocked ? (
              <input
                type="hidden"
                name="end_date"
                value={dateInputValue(campaign.end_date)}
              />
            ) : null}
            <div className="form-grid">
              <div
                className={`field${identityLocked ? " field-locked" : ""}`}
                style={{ gridColumn: "1 / -1" }}
              >
                <label htmlFor="name">
                  Name
                  {identityLocked ? <span className="lock-tag">Locked</span> : null}
                </label>
                <input
                  id="name"
                  name={identityLocked ? undefined : "name"}
                  required={!identityLocked}
                  defaultValue={campaign.name}
                  readOnly={identityLocked}
                  autoComplete="off"
                />
              </div>
              <div className={`field${identityLocked ? " field-locked" : ""}`}>
                <label htmlFor="start_date">
                  Proposed start
                  {identityLocked ? <span className="lock-tag">Locked</span> : null}
                </label>
                <input
                  id="start_date"
                  name={identityLocked ? undefined : "start_date"}
                  type="date"
                  required={!identityLocked}
                  defaultValue={dateInputValue(campaign.start_date)}
                  readOnly={identityLocked}
                  autoComplete="off"
                />
              </div>
              <div className={`field${endLocked ? " field-locked" : ""}`}>
                <label htmlFor="end_date">
                  Proposed end
                  {endLocked ? <span className="lock-tag">Locked</span> : null}
                </label>
                <input
                  id="end_date"
                  name={endLocked ? undefined : "end_date"}
                  type="date"
                  required={!endLocked}
                  defaultValue={dateInputValue(campaign.end_date)}
                  readOnly={endLocked}
                  autoComplete="off"
                />
              </div>
              <div className="field" style={{ gridColumn: "1 / -1" }}>
                <label htmlFor="notes">Notes</label>
                <textarea
                  id="notes"
                  name="notes"
                  rows={3}
                  defaultValue={campaign.notes}
                  autoComplete="off"
                />
              </div>
            </div>
            <div>
              <button className="btn" type="submit">
                Save changes
              </button>
            </div>
          </form>
        </div>
      </section>

      <section className="panel animate-rise stagger-1" style={{ padding: "1.25rem" }}>
        <div className="row space-between wrap" style={{ marginBottom: "0.75rem", gap: "0.75rem" }}>
          <div>
            <h2 className="h-display" style={{ margin: 0, fontSize: "1.3rem" }}>
              Scheduled communications
            </h2>
            <p className="muted" style={{ margin: "0.35rem 0 0" }}>
              Plan email sends on a date. While In flight, due dates (Pacific) attempt
              Resend delivery on campaign list/detail load — placeholder audiences record
              a blocked status instead of a silent skip. Ad hoc send is separate below.
              {communicationsLocked
                ? " Locked after leaving In flight."
                : communicationsEditable
                  ? activeKey === "in_flight"
                    ? " Add or adjust while In flight is active."
                    : " Edit while Audience & communications is active."
                  : " Advance to Audience & communications to edit."}
            </p>
          </div>
          <span className="badge">
            {communicationsLocked ? "Locked" : "Scheduled"}
          </span>
        </div>

        <div
          className="row wrap"
          style={{ gap: "0.5rem", marginBottom: "1rem", alignItems: "center" }}
        >
          {CAMPAIGN_CHANNEL_OPTIONS.map((channel) => (
            <span
              key={channel.id}
              className={channel.available ? "badge badge-live" : "badge"}
              style={
                channel.available
                  ? undefined
                  : { opacity: 0.7, textDecoration: "line-through" }
              }
            >
              {channel.label}
              {channel.available ? "" : " · later"}
            </span>
          ))}
        </div>

        {scheduledCommunications.length === 0 ? (
          <p className="muted">No scheduled communications yet.</p>
        ) : (
          <table
            className="table"
            style={{ marginBottom: communicationsLocked ? 0 : "1.25rem" }}
          >
            <thead>
              <tr>
                <th>Name</th>
                <th>Kind</th>
                <th>Channel</th>
                <th>Planned send</th>
                <th>Status</th>
                <th>Result</th>
                <th>Asset</th>
                {communicationsLocked ? null : <th />}
              </tr>
            </thead>
            <tbody>
              {scheduledCommunications.map((item) => (
                <tr key={item.id}>
                  <td>
                    <div style={{ fontWeight: 600 }}>{item.name || "Untitled"}</div>
                    <div className="muted" style={{ fontSize: "0.85rem", maxWidth: 320 }}>
                      {item.subject
                        ? item.subject
                        : item.body
                          ? `${item.body.slice(0, 72)}${item.body.length > 72 ? "…" : ""}`
                          : "—"}
                    </div>
                  </td>
                  <td>
                    <span className="badge">
                      {formatCampaignCommunicationIntent(item.intent)}
                    </span>
                  </td>
                  <td>
                    <span className="badge">{formatCampaignChannel(item.channel)}</span>
                  </td>
                  <td>
                    {communicationsLocked ? (
                      <span className="muted">
                        {formatDate(item.scheduled_on) || "Unscheduled"}
                      </span>
                    ) : communicationsEditable ? (
                      <form
                        action={updateCampaignCommunication}
                        className="row wrap"
                        style={{ gap: "0.4rem", alignItems: "center" }}
                        autoComplete="off"
                      >
                        <input type="hidden" name="id" value={item.id} />
                        <input type="hidden" name="campaign_id" value={campaign.id} />
                        <input
                          name="scheduled_on"
                          type="date"
                          defaultValue={dateInputValue(item.scheduled_on)}
                          autoComplete="off"
                          style={{ maxWidth: 150 }}
                        />
                        <button className="btn btn-ghost" type="submit">
                          Save
                        </button>
                      </form>
                    ) : (
                      <span className="muted">
                        {formatDate(item.scheduled_on) || "Unscheduled"}
                      </span>
                    )}
                  </td>
                  <td>
                    <span
                      className={
                        item.send_status === "sent"
                          ? "badge badge-live"
                          : item.send_status === "blocked_placeholder" ||
                              item.send_status === "failed"
                            ? "badge badge-warn"
                            : "badge"
                      }
                    >
                      {formatCampaignSendStatus(item.send_status)}
                    </span>
                  </td>
                  <td className="muted" style={{ fontSize: "0.85rem", maxWidth: 320 }}>
                    {item.send_result || "—"}
                  </td>
                  <td className="muted" style={{ fontSize: "0.88rem" }}>
                    {item.asset_id ? (
                      <Link href={`/assets/${item.asset_id}`}>
                        {item.asset_name || "Asset"}
                      </Link>
                    ) : (
                      "Asset removed"
                    )}
                  </td>
                  {communicationsLocked ? null : (
                    <td>
                      {communicationsEditable ? (
                        <form action={removeCampaignCommunication} autoComplete="off">
                          <input type="hidden" name="id" value={item.id} />
                          <input type="hidden" name="campaign_id" value={campaign.id} />
                          <ConfirmSubmitButton
                            label="Remove"
                            confirmMessage={`Remove “${item.name || "this communication"}” from the campaign?`}
                            className="btn btn-ghost"
                          />
                        </form>
                      ) : null}
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        )}

        {communicationsLocked ? null : (
          <form
            action={addCampaignCommunication}
            className="stack"
            style={{
              padding: "1rem",
              borderRadius: 14,
              border: "1px solid var(--line)",
              background: "rgba(255,255,255,0.55)",
            }}
            autoComplete="off"
          >
            <input type="hidden" name="campaign_id" value={campaign.id} />
            <input type="hidden" name="channel" value="email" />
            <h3 style={{ margin: 0, fontSize: "1rem" }}>Add scheduled email</h3>
            <p className="muted" style={{ margin: 0, fontSize: "0.88rem" }}>
              Choose an email asset. Subject and body are copied onto this campaign as a
              scheduled plan (library changes later do not rewrite this row).
            </p>
            {emailAssets.length === 0 ? (
              <p className="muted" style={{ margin: 0 }}>
                No email assets yet.{" "}
                <Link href="/assets/new">Create one in the asset library</Link>.
                Attach stays unavailable until an email asset exists.
              </p>
            ) : null}
            {emailAssets.length === 0 ? null : (
              <div className="form-grid">
                <div className="field" style={{ gridColumn: "1 / -1" }}>
                  <label htmlFor="asset_id">Email asset</label>
                  <select
                    id="asset_id"
                    name="asset_id"
                    required
                    autoComplete="off"
                    disabled={!communicationsEditable}
                  >
                    <option value="">Select an asset…</option>
                    {emailAssets.map((asset) => (
                      <option key={asset.id} value={asset.id}>
                        {asset.name}
                        {asset.subject ? ` — ${asset.subject}` : ""}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="field">
                  <label htmlFor="scheduled_on">Planned send date (optional)</label>
                  <input
                    id="scheduled_on"
                    name="scheduled_on"
                    type="date"
                    autoComplete="off"
                    disabled={!communicationsEditable}
                  />
                </div>
              </div>
            )}
            <div>
              <button
                className="btn"
                type="submit"
                disabled={emailAssets.length === 0 || !communicationsEditable}
                title={
                  !communicationsEditable
                    ? "Available on Audience & communications and In flight"
                    : emailAssets.length === 0
                      ? "Create an email asset before attaching"
                      : undefined
                }
              >
                Attach scheduled communication
              </button>
            </div>
          </form>
        )}
      </section>

      {adHocAllowed ? (
        <section className="panel animate-rise stagger-2" style={{ padding: "1.25rem" }}>
          <div className="row space-between wrap" style={{ marginBottom: "0.75rem", gap: "0.75rem" }}>
            <div>
              <h2 className="h-display" style={{ margin: 0, fontSize: "1.3rem" }}>
                Ad hoc send
              </h2>
              <p className="muted" style={{ margin: "0.35rem 0 0" }}>
                Compose and send now while In flight — separate from scheduled plans.
                {groupsArePlaceholder
                  ? " Recipient groups are still placeholders, so Resend cannot resolve emails yet; compose still saves and records the limitation."
                  : " Delivery uses the campaign recipient groups via Resend."}
                {emailReady
                  ? ""
                  : " Configure RESEND_API_KEY and RESEND_FROM to deliver when emails resolve."}
              </p>
            </div>
            <span className={groupsArePlaceholder ? "badge badge-warn" : "badge badge-live"}>
              {groupsArePlaceholder ? "Audience placeholder" : "Ready to resolve"}
            </span>
          </div>

          {adHocCommunications.length === 0 ? (
            <p className="muted">No ad hoc sends yet.</p>
          ) : (
            <table className="table" style={{ marginBottom: "1.25rem" }}>
              <thead>
                <tr>
                  <th>Name</th>
                  <th>Status</th>
                  <th>Result</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {adHocCommunications.map((item) => (
                  <tr key={item.id}>
                    <td>
                      <div style={{ fontWeight: 600 }}>{item.name || "Ad hoc email"}</div>
                      <div className="muted" style={{ fontSize: "0.85rem", maxWidth: 320 }}>
                        {item.subject || "—"}
                      </div>
                    </td>
                    <td>
                      <span
                        className={
                          item.send_status === "sent"
                            ? "badge badge-live"
                            : item.send_status === "blocked_placeholder" ||
                                item.send_status === "failed"
                              ? "badge badge-warn"
                              : "badge"
                        }
                      >
                        {formatCampaignSendStatus(item.send_status)}
                      </span>
                    </td>
                    <td className="muted" style={{ fontSize: "0.85rem", maxWidth: 360 }}>
                      {item.send_result || "—"}
                    </td>
                    <td>
                      <div className="row wrap" style={{ gap: "0.4rem" }}>
                        {item.send_status !== "sent" ? (
                          <form action={sendCampaignAdHocCommunication} autoComplete="off">
                            <input type="hidden" name="campaign_id" value={campaign.id} />
                            <input type="hidden" name="id" value={item.id} />
                            <button className="btn btn-ghost" type="submit">
                              Retry send
                            </button>
                          </form>
                        ) : null}
                        <form action={removeCampaignCommunication} autoComplete="off">
                          <input type="hidden" name="id" value={item.id} />
                          <input type="hidden" name="campaign_id" value={campaign.id} />
                          <ConfirmSubmitButton
                            label="Remove"
                            confirmMessage={`Remove ad hoc “${item.name || "email"}”?`}
                            className="btn btn-ghost"
                          />
                        </form>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}

          <form
            action={sendCampaignAdHocCommunication}
            className="stack"
            style={{
              padding: "1rem",
              borderRadius: 14,
              border: "1px solid var(--line)",
              background: "rgba(255,255,255,0.55)",
            }}
            autoComplete="off"
          >
            <input type="hidden" name="campaign_id" value={campaign.id} />
            <h3 style={{ margin: 0, fontSize: "1rem" }}>Compose ad hoc email</h3>
            <p className="muted" style={{ margin: 0, fontSize: "0.88rem" }}>
              Optionally start from an email asset, then edit subject/body and send now.
            </p>
            <div className="form-grid">
              {emailAssets.length > 0 ? (
                <div className="field" style={{ gridColumn: "1 / -1" }}>
                  <label htmlFor="adhoc_asset_id">Start from asset (optional)</label>
                  <select
                    id="adhoc_asset_id"
                    name="asset_id"
                    autoComplete="off"
                    defaultValue=""
                  >
                    <option value="">Blank compose…</option>
                    {emailAssets.map((asset) => (
                      <option key={asset.id} value={asset.id}>
                        {asset.name}
                        {asset.subject ? ` — ${asset.subject}` : ""}
                      </option>
                    ))}
                  </select>
                </div>
              ) : null}
              <div className="field" style={{ gridColumn: "1 / -1" }}>
                <label htmlFor="adhoc_name">Label</label>
                <input
                  id="adhoc_name"
                  name="name"
                  placeholder="e.g. Weather delay notice"
                  autoComplete="off"
                />
              </div>
              <div className="field" style={{ gridColumn: "1 / -1" }}>
                <label htmlFor="adhoc_subject">Subject</label>
                <input
                  id="adhoc_subject"
                  name="subject"
                  placeholder="Required unless an asset supplies it"
                  autoComplete="off"
                />
              </div>
              <div className="field" style={{ gridColumn: "1 / -1" }}>
                <label htmlFor="adhoc_body">Body</label>
                <textarea
                  id="adhoc_body"
                  name="body"
                  rows={5}
                  placeholder="Required unless an asset supplies it"
                  autoComplete="off"
                />
              </div>
            </div>
            <div className="row wrap" style={{ gap: "0.75rem", alignItems: "center" }}>
              <button className="btn" type="submit">
                {groupsArePlaceholder ? "Save & attempt send" : "Send now"}
              </button>
              {groupsArePlaceholder ? (
                <span className="muted" style={{ fontSize: "0.88rem" }}>
                  Will save as ad hoc and explain the placeholder audience limit.
                </span>
              ) : null}
            </div>
          </form>
        </section>
      ) : null}

      <section className="panel animate-rise stagger-2" style={{ padding: "1.25rem" }}>
        <div className="row space-between wrap" style={{ marginBottom: "0.75rem", gap: "0.75rem" }}>
          <div>
            <h2 className="h-display" style={{ margin: 0, fontSize: "1.3rem" }}>
              Recipient groups
            </h2>
            <p className="muted" style={{ margin: "0.35rem 0 0" }}>
              {audienceLocked
                ? "Locked after leaving Audience & communications."
                : "Attach saved audiences from Assets or add a placeholder group for planning only."}
            </p>
          </div>
          {audienceLocked ? (
            <span className="badge badge-warn">Locked</span>
          ) : groupsArePlaceholder ? (
            <span className="badge badge-warn">No resolvable emails</span>
          ) : (
            <span className="badge badge-live">Audience attached</span>
          )}
        </div>

        {recipientGroups.length === 0 ? (
          <p className="muted">
            {audienceLocked
              ? "No recipient groups were locked in."
              : "No recipient groups yet."}
          </p>
        ) : (
          <table className="table" style={{ marginBottom: audienceLocked ? 0 : "1.25rem" }}>
            <thead>
              <tr>
                <th>Name</th>
                <th>Description</th>
                <th>Source</th>
                {audienceLocked ? null : <th />}
              </tr>
            </thead>
            <tbody>
              {recipientGroups.map((group) => (
                <tr key={group.id}>
                  <td style={{ fontWeight: 600 }}>{group.name}</td>
                  <td className="muted">{group.description || "—"}</td>
                  <td>
                    {group.source_kind === "audience" ? (
                      <span className="row wrap" style={{ gap: "0.35rem" }}>
                        <span className="badge">Saved audience</span>
                        {group.audience_source_kind === "integration" ? (
                          <span className="badge badge-warn">
                            {formatAudienceIntegrationStatus(
                              group.audience_integration_status,
                            ) || "Stub"}
                          </span>
                        ) : group.audience_source_kind ? (
                          <span className="muted" style={{ fontSize: "0.85rem" }}>
                            {formatAudienceSourceKind(group.audience_source_kind)}
                          </span>
                        ) : null}
                        {group.audience_id ? (
                          <Link href={`/assets/audiences/${group.audience_id}`}>View</Link>
                        ) : null}
                      </span>
                    ) : (
                      <span className="badge badge-warn">placeholder</span>
                    )}
                  </td>
                  {audienceLocked ? null : (
                    <td>
                      <form action={removeCampaignRecipientGroup} autoComplete="off">
                        <input type="hidden" name="id" value={group.id} />
                        <input type="hidden" name="campaign_id" value={campaign.id} />
                        <ConfirmSubmitButton
                          label="Remove"
                          confirmMessage={`Remove recipient group “${group.name}”?`}
                          className="btn btn-ghost"
                        />
                      </form>
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        )}

        {audienceLocked ? null : (
          <>
          <form
            action={addCampaignSavedAudience}
            className="stack"
            style={{
              padding: "1rem",
              borderRadius: 14,
              border: "1px solid var(--line)",
              background: "rgba(22, 53, 40, 0.04)",
              marginBottom: "1rem",
            }}
            autoComplete="off"
          >
            <input type="hidden" name="campaign_id" value={campaign.id} />
            <h3 style={{ margin: 0, fontSize: "1rem" }}>Attach saved audience</h3>
            <p className="muted" style={{ margin: 0, fontSize: "0.88rem" }}>
              CRM and Excel audiences resolve members for Resend delivery. Integration stubs
              attach for planning but do not import contacts yet.
            </p>
            {audiencesAvailableToAttach.length === 0 ? (
              <p className="muted" style={{ margin: 0 }}>
                No unattached audiences.{" "}
                <Link href="/assets/audiences/new">Create one in Assets</Link>.
              </p>
            ) : (
              <div className="row wrap" style={{ gap: "0.75rem", alignItems: "flex-end" }}>
                <div className="field" style={{ flex: "1 1 240px", margin: 0 }}>
                  <label htmlFor="audience_id">Audience</label>
                  <select
                    id="audience_id"
                    name="audience_id"
                    required
                    defaultValue=""
                    disabled={activeKey !== "audience"}
                  >
                    <option value="" disabled>
                      Select audience
                    </option>
                    {audiencesAvailableToAttach.map((audience) => (
                      <option key={audience.id} value={audience.id}>
                        {audience.name} · {formatAudienceSourceKind(audience.source_kind)}
                        {audience.source_kind === "integration"
                          ? " (stub)"
                          : ` · ${audience.member_count ?? 0} members`}
                      </option>
                    ))}
                  </select>
                </div>
                <button
                  className="btn"
                  type="submit"
                  disabled={activeKey !== "audience"}
                >
                  Attach audience
                </button>
              </div>
            )}
          </form>
          <form
            action={addCampaignRecipientGroup}
            className="stack"
            style={{
              padding: "1rem",
              borderRadius: 14,
              border: "1px dashed var(--line)",
              background: "rgba(196, 123, 45, 0.06)",
            }}
            autoComplete="off"
          >
            <input type="hidden" name="campaign_id" value={campaign.id} />
            <h3 style={{ margin: 0, fontSize: "1rem" }}>Add placeholder group</h3>
            <p className="muted" style={{ margin: 0, fontSize: "0.88rem" }}>
              Name the intended audience for planning. No contacts are attached.
            </p>
            <div className="form-grid">
              <div className="field">
                <label htmlFor="group_name">Group name</label>
                <input
                  id="group_name"
                  name="name"
                  required
                  placeholder="e.g. Past landscaping clients"
                  autoComplete="off"
                  disabled={activeKey !== "audience"}
                />
              </div>
              <div className="field" style={{ gridColumn: "1 / -1" }}>
                <label htmlFor="group_description">Description</label>
                <textarea
                  id="group_description"
                  name="description"
                  rows={2}
                  placeholder="Who this group will represent once sourcing exists"
                  autoComplete="off"
                  disabled={activeKey !== "audience"}
                />
              </div>
            </div>
            <div>
              <button
                className="btn btn-secondary"
                type="submit"
                disabled={activeKey !== "audience"}
              >
                Add placeholder group
              </button>
            </div>
          </form>
          </>
        )}
      </section>

      {activeKey === "in_flight" || activeKey === "closeout" ? (
        <section className="panel animate-rise stagger-2" style={{ padding: "1.25rem" }}>
          <div className="row space-between wrap" style={{ marginBottom: "0.75rem", gap: "0.75rem" }}>
            <div>
              <h2 className="h-display" style={{ margin: 0, fontSize: "1.2rem" }}>
                {activeKey === "closeout" ? "Closeout & monitoring" : "In flight · replies"}
              </h2>
              <p className="muted" style={{ margin: "0.35rem 0 0" }}>
                {activeKey === "in_flight"
                  ? `Scheduled activities window${campaign.end_date ? ` until ${formatDate(campaign.end_date)}` : ""}. Log replies under each communication below; repliers are upserted into Clients by email.`
                  : "Scheduled activities have ended. Communications stay locked, but reply logging stays open. Expand a communication to review replies or log one manually."}
              </p>
            </div>
            <span className="badge">{replies.length} total</span>
          </div>

          {communications.length === 0 ? (
            <p className="muted" style={{ margin: 0 }}>
              Attach a scheduled or ad hoc communication first, then log replies here.
            </p>
          ) : (
            <div className="stack" style={{ gap: "0.75rem" }}>
              {communications.map((item) => (
                <CommunicationReplyPanel
                  key={item.id}
                  campaignId={campaign.id}
                  communication={item}
                  replies={repliesByCommunication.get(item.id) ?? []}
                />
              ))}
            </div>
          )}
        </section>
      ) : null}

      <section className="panel animate-rise stagger-3" style={{ padding: "1.25rem" }}>
        <h2 className="h-display" style={{ margin: "0 0 0.5rem", fontSize: "1.2rem" }}>
          Delete
        </h2>
        <p className="muted" style={{ marginTop: 0 }}>
          Permanently removes this campaign, its stages, planned communications, and
          placeholder recipient groups.
        </p>
        <form action={deleteCampaign} autoComplete="off">
          <input type="hidden" name="id" value={campaign.id} />
          <ConfirmSubmitButton
            label="Delete campaign"
            confirmMessage={`Delete “${campaign.name}”? This cannot be undone.`}
            className="btn btn-secondary"
          />
        </form>
      </section>
    </div>
  );
}
