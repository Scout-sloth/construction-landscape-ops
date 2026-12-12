# Plotline

Admin workspace for construction and landscaping operations: CRM pipeline, reusable project lifecycle templates, campaign intake, and integration stubs.

## Stack

- Next.js App Router + TypeScript
- Postgres (Cursor publish-app database) with local PGlite fallback
- Cursor app identity for private/team sign-in

## Modules

- **CRM** — contacts, pipeline stages, follow-ups, convert to project
- **Projects** — construction & landscaping stage templates, advance to completion
- **Campaigns** — campaign records linked to inbound leads
- **Integrations** — email, SMS, SharePoint stubs (coming later)

## Live vs Sandbox

Transactional data (contacts, projects, campaigns, follow-ups, interactions) is scoped by an `environment` column: `live` or `sandbox`. Workflow templates and integration stubs are shared.

- Switch from the sidebar **Live / Sandbox** controls (cookie `plotline_env`).
- Existing rows migrate as `live`.
- Local PGlite file: `.pglite/` (same DB; rows filtered by environment). With `DATABASE_URL`, the same Postgres database stores both environments as tagged rows.

## Local development

```bash
npm install
env -u DATABASE_URL npm run dev
```

Open [http://localhost:3000](http://localhost:3000). Sign in with local demo users:

- **Owner (live):** `liveuser` / `live123`
- **Dev (sandbox):** `sandboxuser` / `sandbox123`

## Build

```bash
env -u DATABASE_URL npm run build
```
