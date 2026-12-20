/**
 * Smoke-test campaign stages + end-date closeout against local PGlite.
 * Run: node scripts/smoke-campaign-lifecycle.mjs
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
  {
    key: "define",
    name: "Define",
    sort_order: 1,
    checklist: "Name, proposed start date, proposed end date",
  },
  {
    key: "audience",
    name: "Audience & communications",
    sort_order: 2,
    checklist: "Select recipient groups; define communications from assets",
  },
  {
    key: "in_flight",
    name: "In flight",
    sort_order: 3,
    checklist:
      "Add or adjust communications from assets; window until end date",
  },
  {
    key: "closeout",
    name: "Closeout & monitoring",
    sort_order: 4,
    checklist: "Scheduled activities ended — monitor responses (stays open)",
  },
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
       values ($1, $2, $3, $4, $5, $6, $7, $8)`,
      [
        id(),
        campaignId,
        def.key,
        def.name,
        def.sort_order,
        status,
        def.checklist,
        status === "done" ? new Date().toISOString() : null,
      ],
    );
  }
}

async function applyCloseout() {
  for (const schema of ["live", "sandbox"]) {
    const rows = await db.query(
      `select c.id as campaign_id, s.id as stage_id
       from ${schema}.campaigns c
       join ${schema}.campaign_stages s
         on s.campaign_id = c.id and s.stage_key = 'in_flight'
       where s.status = 'active'
         and c.end_date is not null
         and c.end_date < $1::date`,
      [today],
    );
    for (const row of rows.rows) {
      await db.query(
        `update ${schema}.campaign_stages
         set status = 'done', completed_at = now()
         where id = $1`,
        [row.stage_id],
      );
      await db.query(
        `update ${schema}.campaign_stages
         set status = 'active'
         where campaign_id = $1 and stage_key = 'closeout' and status = 'pending'`,
        [row.campaign_id],
      );
      await db.query(
        `update ${schema}.campaigns
         set status = 'monitoring', updated_at = now()
         where id = $1`,
        [row.campaign_id],
      );
    }
  }
}

const ids = {
  planning: id(),
  inFlightFuture: id(),
  inFlightEnded: id(),
  inFlightEndsToday: id(),
};

try {
  const check = await db.query(
    `select c.conname, pg_get_constraintdef(c.oid) as def
     from pg_constraint c
     join pg_class t on c.conrelid = t.oid
     join pg_namespace n on t.relnamespace = n.oid
     where n.nspname = 'live' and t.relname = 'campaigns' and c.contype = 'c'
       and pg_get_constraintdef(c.oid) ~* 'status'
       and pg_get_constraintdef(c.oid) !~* 'end_date'`,
  );
  if (check.rows.length !== 1) {
    throw new Error(
      `Expected one live status check, got ${JSON.stringify(check.rows)}`,
    );
  }
  const def = String(check.rows[0]?.def ?? "");
  if (!def.includes("planning") || !def.includes("monitoring")) {
    throw new Error(`Status check missing planning/monitoring: ${def}`);
  }
  if (def.includes("ready_to_launch")) {
    throw new Error(`Status check still has ready_to_launch: ${def}`);
  }

  const stagesTable = await db.query(
    `select 1 as ok from information_schema.tables
     where table_schema = 'live' and table_name = 'campaign_stages'`,
  );
  if (stagesTable.rows.length === 0) {
    throw new Error("live.campaign_stages missing");
  }

  await db.query(
    `insert into live.campaigns (id, name, status, start_date, end_date, notes)
     values ($1, 'smoke-planning', 'planning', $2, $3, '')
     on conflict (id) do update set status = excluded.status,
       start_date = excluded.start_date, end_date = excluded.end_date`,
    [ids.planning, ymdOffset(-2), ymdOffset(5)],
  );
  await seedStages(ids.planning, "define");

  await db.query(
    `insert into live.campaigns (id, name, status, start_date, end_date, notes)
     values ($1, 'smoke-inflight-future', 'active', $2, $3, '')
     on conflict (id) do update set status = excluded.status,
       start_date = excluded.start_date, end_date = excluded.end_date`,
    [ids.inFlightFuture, ymdOffset(-1), ymdOffset(5)],
  );
  await seedStages(ids.inFlightFuture, "in_flight");

  await db.query(
    `insert into live.campaigns (id, name, status, start_date, end_date, notes)
     values ($1, 'smoke-inflight-ended', 'active', $2, $3, '')
     on conflict (id) do update set status = excluded.status,
       start_date = excluded.start_date, end_date = excluded.end_date`,
    [ids.inFlightEnded, ymdOffset(-10), ymdOffset(-1)],
  );
  await seedStages(ids.inFlightEnded, "in_flight");

  await db.query(
    `insert into live.campaigns (id, name, status, start_date, end_date, notes)
     values ($1, 'smoke-inflight-ends-today', 'active', $2, $3, '')
     on conflict (id) do update set status = excluded.status,
       start_date = excluded.start_date, end_date = excluded.end_date`,
    [ids.inFlightEndsToday, ymdOffset(-1), today],
  );
  await seedStages(ids.inFlightEndsToday, "in_flight");

  await applyCloseout();

  const campaigns = await db.query(
    `select id, status from live.campaigns where id = any($1::text[])`,
    [Object.values(ids)],
  );
  const byId = Object.fromEntries(
    campaigns.rows.map((r) => [r.id, r.status]),
  );

  const stages = await db.query(
    `select campaign_id, stage_key, status
     from live.campaign_stages
     where campaign_id = any($1::text[]) and status = 'active'`,
    [Object.values(ids)],
  );
  const activeByCampaign = Object.fromEntries(
    stages.rows.map((r) => [r.campaign_id, r.stage_key]),
  );

  const failures = [];
  if (byId[ids.planning] !== "planning") {
    failures.push(`planning status: got ${byId[ids.planning]}`);
  }
  if (activeByCampaign[ids.planning] !== "define") {
    failures.push(`planning stage: got ${activeByCampaign[ids.planning]}`);
  }
  if (byId[ids.inFlightFuture] !== "active") {
    failures.push(`future status: got ${byId[ids.inFlightFuture]}`);
  }
  if (activeByCampaign[ids.inFlightFuture] !== "in_flight") {
    failures.push(`future stage: got ${activeByCampaign[ids.inFlightFuture]}`);
  }
  if (byId[ids.inFlightEnded] !== "monitoring") {
    failures.push(`ended status: got ${byId[ids.inFlightEnded]}`);
  }
  if (activeByCampaign[ids.inFlightEnded] !== "closeout") {
    failures.push(`ended stage: got ${activeByCampaign[ids.inFlightEnded]}`);
  }
  if (byId[ids.inFlightEndsToday] !== "active") {
    failures.push(`ends-today status: got ${byId[ids.inFlightEndsToday]}`);
  }
  if (activeByCampaign[ids.inFlightEndsToday] !== "in_flight") {
    failures.push(
      `ends-today stage: got ${activeByCampaign[ids.inFlightEndsToday]}`,
    );
  }

  // Closeout must not auto-complete
  const closeoutDone = await db.query(
    `select status from live.campaign_stages
     where campaign_id = $1 and stage_key = 'closeout'`,
    [ids.inFlightEnded],
  );
  if (closeoutDone.rows[0]?.status !== "active") {
    failures.push(`closeout should stay active, got ${closeoutDone.rows[0]?.status}`);
  }

  // Manual In flight → Closeout when end_date was set at create (Define).
  // Driver returns Date objects; locale String().slice(0,10) must NOT be used.
  const manualId = id();
  const futureEnd = ymdOffset(5);
  await db.query(
    `insert into live.campaigns (id, name, status, start_date, end_date, notes)
     values ($1, 'smoke-manual-complete', 'active', $2, $3, '')`,
    [manualId, ymdOffset(-1), futureEnd],
  );
  await seedStages(manualId, "in_flight");
  const manualRow = await db.query(
    `select end_date from live.campaigns where id = $1`,
    [manualId],
  );
  const rawEnd = manualRow.rows[0]?.end_date;
  const badSlice =
    rawEnd == null ? "" : String(rawEnd).slice(0, 10);
  const goodYmd =
    rawEnd instanceof Date
      ? `${rawEnd.getUTCFullYear()}-${String(rawEnd.getUTCMonth() + 1).padStart(2, "0")}-${String(rawEnd.getUTCDate()).padStart(2, "0")}`
      : String(rawEnd ?? "").slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(goodYmd) || goodYmd !== futureEnd) {
    failures.push(`manual end_date normalize: got ${goodYmd} expected ${futureEnd}`);
  }
  if (/^\d{4}-\d{2}-\d{2}$/.test(badSlice) && badSlice !== goodYmd) {
    // Locale String slice can disagree with UTC calendar day — that is the bug.
  } else if (!/^\d{4}-\d{2}-\d{2}$/.test(badSlice)) {
    // Expected on local TZ: "Wed Apr 29" style garbage confirms the root cause.
  }
  if (!rawEnd) {
    failures.push("manual end_date missing after create");
  } else {
    // Simulate advanceCampaignStage In flight complete (end_date present).
    await db.query(
      `update live.campaign_stages
       set status = 'done', completed_at = now()
       where campaign_id = $1 and stage_key = 'in_flight' and status = 'active'`,
      [manualId],
    );
    await db.query(
      `update live.campaign_stages
       set status = 'active'
       where campaign_id = $1 and stage_key = 'closeout' and status = 'pending'`,
      [manualId],
    );
    await db.query(
      `update live.campaigns set status = 'monitoring', updated_at = now() where id = $1`,
      [manualId],
    );
    const after = await db.query(
      `select c.status, s.stage_key, s.status as stage_status
       from live.campaigns c
       join live.campaign_stages s on s.campaign_id = c.id and s.status = 'active'
       where c.id = $1`,
      [manualId],
    );
    if (after.rows[0]?.status !== "monitoring") {
      failures.push(`manual status: got ${after.rows[0]?.status}`);
    }
    if (after.rows[0]?.stage_key !== "closeout") {
      failures.push(`manual stage: got ${after.rows[0]?.stage_key}`);
    }
  }

  // Locked-date preserve: writing locale String slice must not be how we save.
  const preserveId = id();
  await db.query(
    `insert into live.campaigns (id, name, status, start_date, end_date, notes)
     values ($1, 'smoke-preserve-dates', 'planning', $2, $3, '')`,
    [preserveId, ymdOffset(1), ymdOffset(10)],
  );
  const before = await db.query(
    `select start_date, end_date from live.campaigns where id = $1`,
    [preserveId],
  );
  const startObj = before.rows[0].start_date;
  const endObj = before.rows[0].end_date;
  const toYmd = (value) => {
    if (value instanceof Date) {
      return `${value.getUTCFullYear()}-${String(value.getUTCMonth() + 1).padStart(2, "0")}-${String(value.getUTCDate()).padStart(2, "0")}`;
    }
    const match = String(value ?? "").trim().match(/^(\d{4}-\d{2}-\d{2})/);
    return match?.[1] ?? "";
  };
  const startYmd = toYmd(startObj);
  const endYmd = toYmd(endObj);
  await db.query(
    `update live.campaigns set start_date = $2::date, end_date = $3::date where id = $1`,
    [preserveId, startYmd, endYmd],
  );
  const afterPreserve = await db.query(
    `select start_date::text as start_date, end_date::text as end_date
     from live.campaigns where id = $1`,
    [preserveId],
  );
  if (String(afterPreserve.rows[0].start_date).slice(0, 10) !== startYmd) {
    failures.push(
      `preserve start: got ${afterPreserve.rows[0].start_date} expected ${startYmd}`,
    );
  }
  if (String(afterPreserve.rows[0].end_date).slice(0, 10) !== endYmd) {
    failures.push(
      `preserve end: got ${afterPreserve.rows[0].end_date} expected ${endYmd}`,
    );
  }

  // Simulate updateCampaign locked-field resolution: empty form end must keep
  // stored end; Date driver values must normalize before range compare.
  const saveId = id();
  const saveStart = ymdOffset(-3);
  const saveEnd = ymdOffset(7);
  await db.query(
    `insert into live.campaigns (id, name, status, start_date, end_date, notes)
     values ($1, 'smoke-save-dates', 'active', $2, $3, 'notes')`,
    [saveId, saveStart, saveEnd],
  );
  await seedStages(saveId, "in_flight");
  const saveRow = await db.query(
    `select start_date, end_date from live.campaigns where id = $1`,
    [saveId],
  );
  const existingStart = toYmd(saveRow.rows[0].start_date);
  const existingEnd = toYmd(saveRow.rows[0].end_date);
  // In flight: name/start locked after Audience; end still editable.
  const identityLocked = true;
  const endLocked = false;
  const submittedStart = ""; // locked identity field omitted / empty
  const submittedEnd = ""; // empty input must not wipe
  const resolvedStart = identityLocked
    ? existingStart
    : submittedStart || existingStart;
  const resolvedEnd = endLocked
    ? existingEnd
    : submittedEnd || existingEnd;
  if (resolvedStart !== saveStart) {
    failures.push(`save resolve start: got ${resolvedStart} expected ${saveStart}`);
  }
  if (resolvedEnd !== saveEnd) {
    failures.push(`save resolve end: got ${resolvedEnd} expected ${saveEnd}`);
  }
  if (!(existingStart && existingEnd && /^\d{4}-\d{2}-\d{2}$/.test(existingStart))) {
    failures.push(`save existingStart not ymd: ${existingStart}`);
  }
  // Valid range must not look inverted after Date normalization
  if (resolvedEnd < resolvedStart) {
    failures.push(`save false inverted range: ${resolvedStart} → ${resolvedEnd}`);
  }
  // Invalid range detection (inline error path, not throw)
  const badEnd = ymdOffset(-10);
  const invalidRange =
    /^\d{4}-\d{2}-\d{2}$/.test(resolvedStart) &&
    /^\d{4}-\d{2}-\d{2}$/.test(badEnd) &&
    badEnd < resolvedStart;
  if (!invalidRange) {
    failures.push("save invalid range detection failed");
  }
  // Persist a valid end-date edit while start stays locked
  const extendedEnd = ymdOffset(14);
  await db.query(
    `update live.campaigns set end_date = $2::date, updated_at = now() where id = $1`,
    [saveId, extendedEnd],
  );
  const afterSave = await db.query(
    `select start_date::text as start_date, end_date::text as end_date, status
     from live.campaigns where id = $1`,
    [saveId],
  );
  if (String(afterSave.rows[0].start_date).slice(0, 10) !== saveStart) {
    failures.push(`save kept start: got ${afterSave.rows[0].start_date}`);
  }
  if (String(afterSave.rows[0].end_date).slice(0, 10) !== extendedEnd) {
    failures.push(`save updated end: got ${afterSave.rows[0].end_date}`);
  }
  if (afterSave.rows[0].status !== "active") {
    failures.push(`save status drifted: ${afterSave.rows[0].status}`);
  }
  const stillInFlight = await db.query(
    `select status from live.campaign_stages
     where campaign_id = $1 and stage_key = 'in_flight'`,
    [saveId],
  );
  if (stillInFlight.rows[0]?.status !== "active") {
    failures.push(`save stage drifted: ${stillInFlight.rows[0]?.status}`);
  }

  await db.query(`delete from live.campaigns where id = any($1::text[])`, [
    [...Object.values(ids), manualId, preserveId, saveId],
  ]);

  if (failures.length) {
    console.error("FAIL", failures);
    process.exit(1);
  }
  console.log("OK campaign stages smoke (today=", today, ")");
} finally {
  await db.close();
}
