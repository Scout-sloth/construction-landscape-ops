/**
 * Smoke-test Ready-to-launch locks + date transitions against local PGlite.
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

async function applyTransitions() {
  for (const schema of ["live", "sandbox"]) {
    await db.query(
      `update ${schema}.campaigns
       set status = 'completed', updated_at = now()
       where status in ('ready_to_launch', 'active', 'paused')
         and end_date is not null
         and end_date <= $1::date`,
      [today],
    );
    await db.query(
      `update ${schema}.campaigns
       set status = 'active', updated_at = now()
       where status = 'ready_to_launch'
         and start_date is not null
         and start_date <= $1::date`,
      [today],
    );
  }
}

const ids = {
  draftPast: crypto.randomUUID(),
  readyPast: crypto.randomUUID(),
  readyFuture: crypto.randomUUID(),
  activeEnded: crypto.randomUUID(),
};

try {
  // Ensure ready_to_launch is allowed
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
  if (!def.includes("ready_to_launch")) {
    throw new Error(`Status check missing ready_to_launch: ${def}`);
  }

  for (const [id, status, start, end] of [
    [ids.draftPast, "draft", ymdOffset(-2), ymdOffset(5)],
    [ids.readyPast, "ready_to_launch", ymdOffset(-1), ymdOffset(5)],
    [ids.readyFuture, "ready_to_launch", ymdOffset(3), ymdOffset(10)],
    [ids.activeEnded, "active", ymdOffset(-10), ymdOffset(-1)],
  ]) {
    await db.query(
      `insert into live.campaigns (id, name, status, start_date, end_date, notes)
       values ($1, $2, $3, $4, $5, '')
       on conflict (id) do update set status = excluded.status,
         start_date = excluded.start_date, end_date = excluded.end_date`,
      [id, `smoke-${status}`, status, start, end],
    );
  }

  await applyTransitions();

  const rows = await db.query(
    `select id, status from live.campaigns where id = any($1::text[])`,
    [Object.values(ids)],
  );
  const byId = Object.fromEntries(rows.rows.map((r) => [r.id, r.status]));

  const expect = {
    [ids.draftPast]: "draft",
    [ids.readyPast]: "active",
    [ids.readyFuture]: "ready_to_launch",
    [ids.activeEnded]: "completed",
  };

  const failures = [];
  for (const [id, wanted] of Object.entries(expect)) {
    if (byId[id] !== wanted) {
      failures.push(`${id}: got ${byId[id]}, want ${wanted}`);
    }
  }

  await db.query(`delete from live.campaigns where id = any($1::text[])`, [
    Object.values(ids),
  ]);

  if (failures.length) {
    console.error("FAIL", failures);
    process.exit(1);
  }
  console.log("OK campaign lifecycle smoke (today=", today, ")");
} finally {
  await db.close();
}
