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

## Local development

```bash
npm install
env -u DATABASE_URL npm run dev
```

Open [http://localhost:3000](http://localhost:3000). Local identity is simulated via `cursor/identity.dev.ts`.

## Build

```bash
env -u DATABASE_URL npm run build
```
