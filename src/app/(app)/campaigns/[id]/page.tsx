import Link from "next/link";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import {
  addCampaignCommunication,
  addCampaignRecipientGroup,
  advanceCampaignStage,
  deleteCampaign,
  removeCampaignCommunication,
  removeCampaignRecipientGroup,
  updateCampaign,
  updateCampaignCommunication,
} from "@/actions/campaigns";
import { ConfirmSubmitButton } from "@/components/confirm-submit-button";
import { PageHeader } from "@/components/page-header";
import {
  isCampaignAudienceLocked,
  isCampaignCommunicationsLocked,
  isCampaignDetailsLocked,
  isCampaignEndDateLocked,
  isCampaignIdentityLocked,
} from "@/lib/campaign-lifecycle";
import { dateInputValue, formatDate } from "@/lib/format";
import { listAssets } from "@/lib/queries/assets";
import {
  getCampaign,
  listCampaignCommunications,
  listCampaignRecipientGroups,
  listCampaignStages,
} from "@/lib/queries/campaigns";
import {
  CAMPAIGN_CHANNEL_OPTIONS,
  formatCampaignChannel,
  formatCampaignStatus,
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

export default function CampaignDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ stage?: string; save?: string; reason?: string }>;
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
  searchParams: Promise<{ stage?: string; save?: string; reason?: string }>;
}) {
  const { id } = await params;
  const query = await searchParams;
  await connection();
  const [campaign, stages, communications, recipientGroups, emailAssets] =
    await Promise.all([
      getCampaign(id),
      listCampaignStages(id),
      listCampaignCommunications(id),
      listCampaignRecipientGroups(id),
      listAssets("email"),
    ]);
  if (!campaign) notFound();

  const identityLocked = isCampaignIdentityLocked(stages);
  const detailsLocked = isCampaignDetailsLocked(stages);
  const audienceLocked = isCampaignAudienceLocked(stages);
  const communicationsLocked = isCampaignCommunicationsLocked(stages);
  const endLocked = isCampaignEndDateLocked(stages);
  const activeKey = stages.find((s) => s.status === "active")?.stage_key;
  const communicationsEditable =
    activeKey === "audience" || activeKey === "in_flight";
  const dateRangeLabel =
    campaign.start_date || campaign.end_date
      ? `${formatDate(campaign.start_date) || "—"} → ${formatDate(campaign.end_date) || "—"}`
      : "No date range yet";
  const stageError =
    query.stage === "error" ? stageErrorMessage(query.reason) : null;
  const saveError =
    query.save === "error" ? saveErrorMessage(query.reason) : null;
  const bannerError = saveError || stageError;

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

      {identityLocked || detailsLocked || audienceLocked || communicationsLocked ? (
        <div className="lock-banner animate-rise" role="status">
          <strong>Stage locks</strong>
          <span className="muted">
            {identityLocked
              ? " Name and proposed start are locked after Audience & communications."
              : detailsLocked
                ? " Notes are locked after Define. Name and proposed start stay editable through Audience & communications."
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
              : detailsLocked
                ? " End date stays editable through In flight."
                : ""}
            {" Closeout stays open for response monitoring."}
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
            {detailsLocked ? (
              <input type="hidden" name="notes" value={campaign.notes} />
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
              <div
                className={`field${detailsLocked ? " field-locked" : ""}`}
                style={{ gridColumn: "1 / -1" }}
              >
                <label htmlFor="notes">
                  Notes
                  {detailsLocked ? <span className="lock-tag">Locked</span> : null}
                </label>
                <textarea
                  id="notes"
                  name={detailsLocked ? undefined : "notes"}
                  rows={3}
                  defaultValue={campaign.notes}
                  readOnly={detailsLocked}
                  autoComplete="off"
                />
              </div>
            </div>
            {!identityLocked || !detailsLocked || !endLocked ? (
              <div>
                <button className="btn" type="submit">
                  Save changes
                </button>
              </div>
            ) : null}
          </form>
        </div>
      </section>

      <section className="panel animate-rise stagger-1" style={{ padding: "1.25rem" }}>
        <div className="row space-between wrap" style={{ marginBottom: "0.75rem", gap: "0.75rem" }}>
          <div>
            <h2 className="h-display" style={{ margin: 0, fontSize: "1.3rem" }}>
              Planned communications
            </h2>
            <p className="muted" style={{ margin: "0.35rem 0 0" }}>
              Email now. Social, SMS, and print delivery can use the same model later.
              Sends are not executed from here yet — schedule and preconfigure only.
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
            {communicationsLocked ? "Locked" : "Send later"}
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

        {communications.length === 0 ? (
          <p className="muted">No planned communications yet.</p>
        ) : (
          <table
            className="table"
            style={{ marginBottom: communicationsLocked ? 0 : "1.25rem" }}
          >
            <thead>
              <tr>
                <th>Name</th>
                <th>Channel</th>
                <th>Planned send</th>
                <th>Asset</th>
                {communicationsLocked ? null : <th />}
              </tr>
            </thead>
            <tbody>
              {communications.map((item) => (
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
                    <span className="badge">{formatCampaignChannel(item.channel)}</span>
                  </td>
                  <td>
                    {communicationsLocked ? (
                      <span className="muted">
                        {formatDate(item.scheduled_on) || "Unscheduled"}
                      </span>
                    ) : (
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
                    )}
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
                      <form action={removeCampaignCommunication} autoComplete="off">
                        <input type="hidden" name="id" value={item.id} />
                        <input type="hidden" name="campaign_id" value={campaign.id} />
                        <ConfirmSubmitButton
                          label="Remove"
                          confirmMessage={`Remove “${item.name || "this communication"}” from the campaign?`}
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
            <h3 style={{ margin: 0, fontSize: "1rem" }}>Add email communication</h3>
            <p className="muted" style={{ margin: 0, fontSize: "0.88rem" }}>
              Choose an email asset. Subject and body are copied onto this campaign as a
              planned send (library changes later do not rewrite this row).
            </p>
            {emailAssets.length === 0 ? (
              <p className="muted" style={{ margin: 0 }}>
                No email assets yet.{" "}
                <Link href="/assets/new">Create one in the asset library</Link>.
              </p>
            ) : (
              <div className="form-grid">
                <div className="field" style={{ gridColumn: "1 / -1" }}>
                  <label htmlFor="asset_id">Email asset</label>
                  <select id="asset_id" name="asset_id" required autoComplete="off">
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
                  />
                </div>
              </div>
            )}
            <div>
              <button
                className="btn"
                type="submit"
                disabled={emailAssets.length === 0 || !communicationsEditable}
              >
                Attach communication
              </button>
            </div>
          </form>
        )}
      </section>

      <section className="panel animate-rise stagger-2" style={{ padding: "1.25rem" }}>
        <div className="row space-between wrap" style={{ marginBottom: "0.75rem", gap: "0.75rem" }}>
          <div>
            <h2 className="h-display" style={{ margin: 0, fontSize: "1.3rem" }}>
              Recipient groups
            </h2>
            <p className="muted" style={{ margin: "0.35rem 0 0" }}>
              {audienceLocked
                ? "Locked after leaving Audience & communications."
                : "Placeholder only — not sourced from CRM, lists, or segments. Real audience sourcing comes later."}
            </p>
          </div>
          {audienceLocked ? (
            <span className="badge badge-warn">Locked</span>
          ) : (
            <span className="badge badge-warn">Placeholder</span>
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
                    <span className="badge badge-warn">placeholder</span>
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
        )}
      </section>

      {activeKey === "in_flight" || activeKey === "closeout" ? (
        <section className="panel animate-rise stagger-2" style={{ padding: "1.25rem" }}>
          <h2 className="h-display" style={{ margin: "0 0 0.5rem", fontSize: "1.2rem" }}>
            {activeKey === "closeout" ? "Closeout & monitoring" : "In flight"}
          </h2>
          <p className="muted" style={{ marginTop: 0 }}>
            {activeKey === "in_flight"
              ? `Scheduled activities window${campaign.end_date ? ` until ${formatDate(campaign.end_date)}` : ""}. You can still attach communications from assets above. Completing this stage (or reaching the end date) moves into Closeout & monitoring. Email blast send is deferred.`
              : "Scheduled activities have ended. Communications and recipient groups are locked. This stage stays open for response monitoring — it is not a terminal archive. Response logging lands in a later slice."}
          </p>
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
