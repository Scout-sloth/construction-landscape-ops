# Plotline

Admin workspace for construction and landscaping operations: CRM pipeline, reusable project lifecycle templates, advertising campaigns, asset library, and integration stubs.

## Stack

- Next.js App Router + TypeScript
- Postgres (or local PGlite when `DATABASE_URL` is unset)
- Local username/password auth (Prod → live, Dev → sandbox)

## Modules

- **CRM** — contacts, pipeline stages, follow-ups, convert to project
- **Projects** — construction & landscaping stage templates, advance to completion
- **Campaigns** — timed advertising campaigns with asset-based email communications and placeholder recipient groups; due scheduled emails attempt send (or record a clear block) when In flight and the Pacific calendar date is reached
- **Assets** — shared reusable email/SMS/flyer (and custom) content library
- **Exports** — CSV download for clients (+ interactions) and projects (session environment only)
- **Integrations** — Resend email (env-configured), SMS/SharePoint stubs

## Live vs Sandbox

Transactional data lives in separate Postgres schemas with mirrored tables:

| Schema | Tables |
| --- | --- |
| `live` | `contacts`, `projects`, `project_stages`, `follow_ups`, `contact_interactions`, `campaigns`, `campaign_communications`, `campaign_recipient_groups` |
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

### Scheduled campaign emails (local MVP)

When a campaign is **In flight**, scheduled email rows with `scheduled_on` on or before today’s Pacific date are processed automatically when you open **Campaigns** list or a campaign detail page (same maintenance pass as end-date closeout). Placeholder recipient groups record **Blocked (placeholder audience)** with an explicit result message — not a silent no-op. When groups resolve to CRM emails and Resend is configured, delivery uses the existing Resend adapter.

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
