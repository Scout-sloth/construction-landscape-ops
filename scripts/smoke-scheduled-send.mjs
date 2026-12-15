/**
 * Smoke due-scheduled communication selection + blocked_placeholder update.
 * Mirrors processDueScheduledCampaignEmails against local PGlite (no Resend).
 * Run: node scripts/smoke-scheduled-send.mjs
 */
import path from "node:path";
import { PGlite } from "@electric-sql/pglite";

const root = process.cwd();
const db = new PGlite(path.join(root, ".pglite"));
const today = new Intl.DateTimeFormat("en-CA", {
  timeZone: "America/Los_Angeles",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
}).format(new Date());

function ymdOffset(days) {
  const [y, m, d] = today.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + days));
  return dt.toISOString().slice(0, 10);
}

function id() {
  return crypto.randomUUID();
}

const STAGE_DEFS = [
  { key: "define", name: "Define", sort_order: 1 },
  { key: "audience", name: "Audience & communications", sort_order: 2 },
  { key: "in_flight", name: "In flight", sort_order: 3 },
  { key: "closeout", name: "Closeout & monitoring", sort_order: 4 },
];

async function seedStages(campaignId, activeKey) {
  for (const def of STAGE_DEFS) {
    let status = "pending";
    if (def.key === activeKey) status = "active";
    else if (
      STAGE_DEFS.findIndex((d) => d.key === def.key) <
      STAGE_DEFS.findIndex((d) => d.key === activeKey)
    ) {
      status = "done";
    }
    await db.query(
      `insert into live.campaign_stages
        (id, campaign_id, stage_key, name, sort_order, status, checklist, completed_at)
       values ($1, $2, $3, $4, $5, $6, '', $7)`,
      [
        id(),
        campaignId,
        def.key,
        def.name,
        def.sort_order,
        status,
        status === "done" ? new Date().toISOString() : null,
      ],
    );
  }
}

async function findDue(todayYmd) {
  const rows = await db.query(
    `select cc.id, cc.campaign_id, cc.name
     from live.campaign_communications cc
     join live.campaigns c on c.id = cc.campaign_id
     join live.campaign_stages s
       on s.campaign_id = c.id and s.stage_key = 'in_flight'
     where s.status = 'active'
       and coalesce(nullif(trim(cc.intent), ''), 'scheduled') = 'scheduled'
       and lower(trim(cc.channel)) = 'email'
       and cc.scheduled_on is not null
       and cc.scheduled_on <= $1::date
       and coalesce(nullif(trim(cc.send_status), ''), 'planned') = 'planned'
     order by cc.scheduled_on asc`,
    [todayYmd],
  );
  return rows.rows;
}

try {
  const campaignDue = id();
  const campaignFuture = id();
  const campaignAudience = id();
  const campaignIds = [campaignDue, campaignFuture, campaignAudience];

  await db.query(
    `insert into live.campaigns (id, name, status, start_date, end_date, notes)
     values ($1, 'smoke-sched-due', 'active', $2, $3, '')`,
    [campaignDue, ymdOffset(-2), ymdOffset(5)],
  );
  await seedStages(campaignDue, "in_flight");
  await db.query(
    `insert into live.campaign_recipient_groups
      (id, campaign_id, name, description, source_kind, sort_order)
     values ($1, $2, 'Placeholder HOA', 'smoke', 'placeholder', 1)`,
    [id(), campaignDue],
  );

  const dueComm = id();
  const futureComm = id();
  const audienceComm = id();
  const adHocComm = id();

  await db.query(
    `insert into live.campaign_communications
      (id, campaign_id, asset_id, channel, name, subject, body, scheduled_on,
       intent, send_status, send_result, sort_order)
     values
      ($1, $2, null, 'email', 'Due mail', 'Hello', 'Body', $3,
       'scheduled', 'planned', '', 1),
      ($4, $5, null, 'email', 'Future mail', 'Later', 'Body', $6,
       'scheduled', 'planned', '', 1),
      ($7, $8, null, 'email', 'Ad hoc', 'Now', 'Body', null,
       'ad_hoc', 'planned', '', 2)`,
    [
      dueComm,
      campaignDue,
      today,
      futureComm,
      campaignDue,
      ymdOffset(3),
      adHocComm,
      campaignDue,
    ],
  );

  await db.query(
    `insert into live.campaigns (id, name, status, start_date, end_date, notes)
     values ($1, 'smoke-sched-future-camp', 'active', $2, $3, '')`,
    [campaignFuture, ymdOffset(-1), ymdOffset(10)],
  );
  await seedStages(campaignFuture, "in_flight");
  await db.query(
    `insert into live.campaign_communications
      (id, campaign_id, asset_id, channel, name, subject, body, scheduled_on,
       intent, send_status, sort_order)
     values ($1, $2, null, 'email', 'Other future', 'Hi', 'Body', $3,
             'scheduled', 'planned', 1)`,
    [id(), campaignFuture, ymdOffset(2)],
  );

  await db.query(
    `insert into live.campaigns (id, name, status, start_date, end_date, notes)
     values ($1, 'smoke-sched-audience', 'planning', $2, $3, '')`,
    [campaignAudience, ymdOffset(-1), ymdOffset(5)],
  );
  await seedStages(campaignAudience, "audience");
  await db.query(
    `insert into live.campaign_communications
      (id, campaign_id, asset_id, channel, name, subject, body, scheduled_on,
       intent, send_status, sort_order)
     values ($1, $2, null, 'email', 'Audience due', 'Hi', 'Body', $3,
             'scheduled', 'planned', 1)`,
    [audienceComm, campaignAudience, today],
  );

  const dueBefore = await findDue(today);
  const dueIds = new Set(dueBefore.map((r) => r.id));
  const failures = [];

  if (!dueIds.has(dueComm)) {
    failures.push("expected due scheduled communication to be selected");
  }
  if (dueIds.has(futureComm)) {
    failures.push("future scheduled_on must not be due");
  }
  if (dueIds.has(adHocComm)) {
    failures.push("ad_hoc intent must not be selected as scheduled due");
  }
  if (dueIds.has(audienceComm)) {
    failures.push("Audience-stage campaign must not send scheduled yet");
  }

  // Simulate placeholder block (no CRM emails).
  const blockMsg =
    "Scheduled send due, but recipient groups (1) are still placeholders with no CRM emails. Delivery blocked until real audience sourcing is wired.";
  await db.query(
    `update live.campaign_communications set
       send_status = 'blocked_placeholder',
       send_result = $2,
       updated_at = now()
     where id = $1`,
    [dueComm, blockMsg],
  );

  const after = await db.query(
    `select send_status, send_result from live.campaign_communications where id = $1`,
    [dueComm],
  );
  if (after.rows[0]?.send_status !== "blocked_placeholder") {
    failures.push(`status: ${after.rows[0]?.send_status}`);
  }
  if (!String(after.rows[0]?.send_result ?? "").includes("placeholders")) {
    failures.push(`result missing placeholder wording: ${after.rows[0]?.send_result}`);
  }

  const dueAfter = await findDue(today);
  if (dueAfter.some((r) => r.id === dueComm)) {
    failures.push("blocked row must not stay due/planned");
  }

  await db.query(`delete from live.campaigns where id = any($1::text[])`, [
    campaignIds,
  ]);

  if (failures.length) {
    console.error("smoke-scheduled-send: fail", failures);
    process.exitCode = 1;
  } else {
    console.log("smoke-scheduled-send: ok (today=", today, ")");
  }
} catch (error) {
  console.error("smoke-scheduled-send: fail", error);
  process.exitCode = 1;
} finally {
  await db.close();
}
