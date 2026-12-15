/**
 * Cron-friendly helper for localhost: hits the due-scheduled-emails job
 * while `npm run dev` is running. Pass a session cookie if you have one;
 * otherwise open /campaigns in the browser (load also runs the job).
 *
 *   node scripts/run-due-scheduled-emails.mjs
 *   PLOTLINE_COOKIE="plotline_session=..." node scripts/run-due-scheduled-emails.mjs
 */
const base = (process.env.PLOTLINE_BASE_URL || "http://localhost:3000").replace(
  /\/$/,
  "",
);
const cookie = process.env.PLOTLINE_COOKIE?.trim() ?? "";

const headers = { Accept: "application/json" };
if (cookie) headers.Cookie = cookie;

const res = await fetch(`${base}/api/jobs/due-scheduled-emails`, {
  method: "POST",
  headers,
});

const text = await res.text();
let body;
try {
  body = JSON.parse(text);
} catch {
  body = { raw: text };
}

if (!res.ok) {
  console.error("due-scheduled-emails failed", res.status, body);
  console.error(
    "Tip: sign in at the app, or set PLOTLINE_COOKIE, or just open /campaigns — list/detail load runs the same job.",
  );
  process.exitCode = 1;
} else {
  console.log(JSON.stringify(body, null, 2));
}
