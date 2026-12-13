# Plotline

Admin workspace for construction and landscaping operations: CRM pipeline, reusable project lifecycle templates, campaign intake, and integration stubs.

## Stack

- Next.js App Router + TypeScript
- Postgres (or local PGlite when `DATABASE_URL` is unset)
- Local username/password auth (Owner → live, Dev → sandbox)

## Modules

- **CRM** — contacts, pipeline stages, follow-ups, convert to project
- **Projects** — construction & landscaping stage templates, advance to completion
- **Campaigns** — campaign records linked to inbound leads
- **Exports** — CSV download for clients (+ interactions), projects, and campaigns (session environment only)
- **Integrations** — email, SMS, SharePoint stubs (coming later)

## Live vs Sandbox

Transactional data lives in separate Postgres schemas with mirrored tables:

| Schema | Tables |
| --- | --- |
| `live` | `campaigns`, `contacts`, `projects`, `project_stages`, `follow_ups`, `contact_interactions` |
| `sandbox` | same mirrored set |
| `public` (shared) | `users`, `workflow_templates`, `workflow_template_stages`, `integrations` |

App queries go through `src/lib/repo.ts` (`envSql` / `tablesFor`) so the same code path targets the active environment’s schema. Owner accounts are locked to **live**; Dev accounts to **sandbox**.

Local PGlite file: `.pglite/`. Migration `006_env_schemas.sql` moves legacy `environment`-column rows into the schemas.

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
