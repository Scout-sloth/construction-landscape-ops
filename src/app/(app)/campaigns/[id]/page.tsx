import Link from "next/link";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import {
  addCampaignCommunication,
  addCampaignRecipientGroup,
  deleteCampaign,
  removeCampaignCommunication,
  removeCampaignRecipientGroup,
  updateCampaign,
  updateCampaignCommunication,
} from "@/actions/campaigns";
import { ConfirmSubmitButton } from "@/components/confirm-submit-button";
import { PageHeader } from "@/components/page-header";
import { isCampaignLaunchLocked } from "@/lib/campaign-lifecycle";
import { dateInputValue, formatDate } from "@/lib/format";
import { listAssets } from "@/lib/queries/assets";
import {
  getCampaign,
  listCampaignCommunications,
  listCampaignRecipientGroups,
} from "@/lib/queries/campaigns";
import {
  CAMPAIGN_CHANNEL_OPTIONS,
  CAMPAIGN_STATUSES,
  formatCampaignChannel,
  formatCampaignStatus,
} from "@/lib/types";

export default function CampaignDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  return (
    <Suspense fallback={<p className="muted">Loading campaign…</p>}>
      <CampaignDetail params={params} />
    </Suspense>
  );
}

async function CampaignDetail({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  await connection();
  const [campaign, communications, recipientGroups, emailAssets] =
    await Promise.all([
      getCampaign(id),
      listCampaignCommunications(id),
      listCampaignRecipientGroups(id),
      listAssets("email"),
    ]);
  if (!campaign) notFound();

  const locked = isCampaignLaunchLocked(campaign.status);
  const dateRangeLabel =
    campaign.start_date || campaign.end_date
      ? `${formatDate(campaign.start_date) || "—"} → ${formatDate(campaign.end_date) || "—"}`
      : "No date range yet";

  return (
    <div className="stack">
      <PageHeader
        eyebrow={`Campaigns · ${formatCampaignStatus(campaign.status)}`}
        title={campaign.name}
        description={`${dateRangeLabel}. Preconfigure email communications from assets before the campaign starts. Recipient groups are placeholders only.`}
        actions={
          <Link className="btn btn-secondary" href="/campaigns">
            All campaigns
          </Link>
        }
      />

      {locked ? (
        <div className="lock-banner animate-rise" role="status">
          <strong>Locked for launch</strong>
          <span className="muted">
            Name, notes, start date, and recipient groups are read-only. You can
            still change status or end date, and add planned communications.
            Ready-to-launch campaigns become Active on the start date; end date
            closes the campaign.
          </span>
        </div>
      ) : null}

      <section className="panel animate-rise" style={{ padding: "1.25rem" }}>
        <h2 className="h-display" style={{ margin: "0 0 1rem", fontSize: "1.3rem" }}>
          Campaign details
        </h2>
        <form action={updateCampaign} className="stack" autoComplete="off">
          <input type="hidden" name="id" value={campaign.id} />
          {locked ? (
            <>
              <input type="hidden" name="name" value={campaign.name} />
              <input
                type="hidden"
                name="start_date"
                value={dateInputValue(campaign.start_date)}
              />
              <input type="hidden" name="notes" value={campaign.notes} />
            </>
          ) : null}
          <div className="form-grid">
            <div
              className={`field${locked ? " field-locked" : ""}`}
              style={{ gridColumn: "1 / -1" }}
            >
              <label htmlFor="name">
                Name
                {locked ? <span className="lock-tag">Locked</span> : null}
              </label>
              <input
                id="name"
                name={locked ? undefined : "name"}
                required={!locked}
                defaultValue={campaign.name}
                readOnly={locked}
                autoComplete="off"
              />
            </div>
            <div className="field">
              <label htmlFor="status">Status</label>
              <select
                id="status"
                name="status"
                defaultValue={campaign.status}
                autoComplete="off"
              >
                {CAMPAIGN_STATUSES.map((status) => (
                  <option key={status.id} value={status.id}>
                    {status.label}
                  </option>
                ))}
              </select>
            </div>
            <div className={`field${locked ? " field-locked" : ""}`}>
              <label htmlFor="start_date">
                Start date
                {locked ? <span className="lock-tag">Locked</span> : null}
              </label>
              <input
                id="start_date"
                name={locked ? undefined : "start_date"}
                type="date"
                defaultValue={dateInputValue(campaign.start_date)}
                readOnly={locked}
                autoComplete="off"
              />
            </div>
            <div className="field">
              <label htmlFor="end_date">End date</label>
              <input
                id="end_date"
                name="end_date"
                type="date"
                defaultValue={dateInputValue(campaign.end_date)}
                autoComplete="off"
              />
            </div>
            <div
              className={`field${locked ? " field-locked" : ""}`}
              style={{ gridColumn: "1 / -1" }}
            >
              <label htmlFor="notes">
                Notes
                {locked ? <span className="lock-tag">Locked</span> : null}
              </label>
              <textarea
                id="notes"
                name={locked ? undefined : "notes"}
                rows={3}
                defaultValue={campaign.notes}
                readOnly={locked}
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
              {locked
                ? " You can still attach new communications after launch lock."
                : ""}
            </p>
          </div>
          <span className="badge">Send later</span>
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
          <table className="table" style={{ marginBottom: "1.25rem" }}>
            <thead>
              <tr>
                <th>Name</th>
                <th>Channel</th>
                <th>Planned send</th>
                <th>Asset</th>
                <th />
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
                </tr>
              ))}
            </tbody>
          </table>
        )}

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
                <input id="scheduled_on" name="scheduled_on" type="date" autoComplete="off" />
              </div>
            </div>
          )}
          <div>
            <button
              className="btn"
              type="submit"
              disabled={emailAssets.length === 0}
            >
              Attach communication
            </button>
          </div>
        </form>
      </section>

      <section className="panel animate-rise stagger-2" style={{ padding: "1.25rem" }}>
        <div className="row space-between wrap" style={{ marginBottom: "0.75rem", gap: "0.75rem" }}>
          <div>
            <h2 className="h-display" style={{ margin: 0, fontSize: "1.3rem" }}>
              Recipient groups
            </h2>
            <p className="muted" style={{ margin: "0.35rem 0 0" }}>
              {locked
                ? "Locked for launch — groups cannot be added, edited, or removed."
                : "Placeholder only — not sourced from CRM, lists, or segments. Real audience sourcing comes later."}
            </p>
          </div>
          {locked ? (
            <span className="badge badge-warn">Locked</span>
          ) : (
            <span className="badge badge-warn">Placeholder</span>
          )}
        </div>

        {recipientGroups.length === 0 ? (
          <p className="muted">
            {locked ? "No recipient groups were locked in." : "No recipient groups yet."}
          </p>
        ) : (
          <table className="table" style={{ marginBottom: locked ? 0 : "1.25rem" }}>
            <thead>
              <tr>
                <th>Name</th>
                <th>Description</th>
                <th>Source</th>
                {locked ? null : <th />}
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
                  {locked ? null : (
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

        {locked ? null : (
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
                />
              </div>
            </div>
            <div>
              <button className="btn btn-secondary" type="submit">
                Add placeholder group
              </button>
            </div>
          </form>
        )}
      </section>

      <section className="panel animate-rise stagger-3" style={{ padding: "1.25rem" }}>
        <h2 className="h-display" style={{ margin: "0 0 0.5rem", fontSize: "1.2rem" }}>
          Delete
        </h2>
        <p className="muted" style={{ marginTop: 0 }}>
          Permanently removes this campaign, its planned communications, and placeholder
          recipient groups.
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
