# Plotline

Admin workspace for construction and landscaping operations: CRM pipeline, reusable project lifecycle templates, advertising campaigns, asset library, and integration stubs.

## Stack

- Next.js App Router + TypeScript
- Postgres (or local PGlite when `DATABASE_URL` is unset)
- Local username/password auth (Prod → live, Dev → sandbox)

## Modules

- **CRM** — contacts, pipeline stages, follow-ups, convert to project
- **Projects** — construction & landscaping stage templates, advance to completion
- **Campaigns** — timed advertising campaigns with asset-based email communications and saved audience recipient groups; due scheduled emails attempt send (or record a clear block) when In flight and the Pacific calendar date is reached
- **Assets** — shared reusable email/SMS/flyer (and custom) content library
- **Exports** — CSV download for clients (+ interactions) and projects (session environment only)
- **Integrations** — Resend email (env-configured), SMS/SharePoint stubs

## Live vs Sandbox

Transactional data lives in separate Postgres schemas with mirrored tables:

| Schema | Tables |
| --- | --- |
| `live` | `contacts`, `projects`, `project_stages`, `follow_ups`, `contact_interactions`, `contact_email_sends`, `contact_email_replies`, `campaigns`, `campaign_communications`, `campaign_recipient_groups` |
| `sandbox` | same mirrored set |
| `public` (shared) | `users`, `workflow_templates`, `workflow_template_stages`, `assets`, `integrations` |

App queries go through `src/lib/repo.ts` (`envSql` / `tablesFor`) so the same code path targets the active environment’s schema. Prod accounts are locked to **live**; Dev accounts to **sandbox**.

Local PGlite file: `.pglite/`. Migration `006_env_schemas.sql` moves legacy `environment`-column rows into the schemas.

## Local development

```bash
npm install
cp .env.example .env.local   # set RESEND_API_KEY and RESEND_FROM
env -u DATABASE_URL npm run dev
```

Open [http://localhost:3000](http://localhost:3000). Sign in with local demo users:

- **Prod (live):** `liveuser` / `live123`
- **Dev (sandbox):** `sandboxuser` / `sandbox123`

### Email (Resend)

- Keys live only in `.env.local` (gitignored). Never commit secrets.
- Integrations → **Send test email**, or CRM contact → **Send email**.
- With `onboarding@resend.dev`, Resend delivers only to the email on your Resend account.

### Inbound campaign replies (Resend)

1. In Resend → **Emails** → **Receiving**, copy your `*.resend.app` receiving domain (or verify a custom MX domain).
2. Set `RESEND_INBOUND_DOMAIN` in `.env.local` to that domain (no `https://`, no path).
3. Campaign, CRM client, project, and Integrations sends then set **Reply-To** to `plotline+{live|sandbox}+{routeId}@{domain}`. Campaign mail uses the communication id; client mail uses the send id. Replies map to the matching campaign communication or client.
4. Add a webhook: Resend → **Webhooks** → **Add Webhook** → URL `https://<public-host>/api/webhooks/resend` → event **`email.received`**. Production is `https://ihavebricksyoubuymybricks.com/api/webhooks/resend`.
5. Copy the webhook **signing secret** (`whsec_…`) into `RESEND_WEBHOOK_SECRET` (never paste secrets into chat). Restart `npm run dev`.
6. Localhost is not reachable from Resend — use a tunnel (`ngrok http 3000` or `cloudflared tunnel --url http://localhost:3000`) and put that HTTPS origin in the webhook URL. Neither tool was installed on this machine when inbound was wired; install one if you need live webhook tests locally.
7. Manual **Log reply** on the campaign page still works without inbound. Client-mail replies show on the CRM client page.

### Scheduled campaign emails (local MVP)

Scheduled communications and recipient groups appear once Define is complete, during **Audience & communications** and later stages. Scheduled communications can be attached during **Audience & communications** and **In flight**. When a campaign is **In flight**, scheduled email rows with `scheduled_on` on or before today’s Pacific date are processed automatically when you open **Campaigns** list or a campaign detail page. End-date closeout runs after that last Pacific day, so the end date itself stays In flight. Placeholder recipient groups record **Blocked (placeholder audience)** with an explicit result message — not a silent no-op. When groups resolve to CRM emails and Resend is configured, delivery uses the existing Resend adapter.

Optional cron-friendly nudge while `npm run dev` is running (requires a signed-in session cookie):

```bash
npm run jobs:due-scheduled-emails
# or: PLOTLINE_COOKIE="…" npm run jobs:due-scheduled-emails
```

Or `POST` / `GET` `/api/jobs/due-scheduled-emails` while logged in.

## Build

```bash
env -u DATABASE_URL npm run build
```
