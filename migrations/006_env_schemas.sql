-- Split env-scoped app data into Postgres schemas `live` and `sandbox`
-- so future permissions can differ per environment.
-- Shared reference/auth data stays in public:
--   users, workflow_templates, workflow_template_stages, integrations.

create schema if not exists live;
create schema if not exists sandbox;

-- ---- table definitions (mirrored; no environment column) ----

create table if not exists live.campaigns (
  id text primary key,
  name text not null,
  channel text not null default 'other'
    check (channel in ('google_ads', 'facebook', 'referral', 'print', 'direct_mail', 'other')),
  budget numeric(12, 2) not null default 0,
  start_date date,
  end_date date,
  status text not null default 'draft'
    check (status in ('draft', 'active', 'paused', 'completed')),
  notes text not null default '',
  created_by text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists sandbox.campaigns (
  id text primary key,
  name text not null,
  channel text not null default 'other'
    check (channel in ('google_ads', 'facebook', 'referral', 'print', 'direct_mail', 'other')),
  budget numeric(12, 2) not null default 0,
  start_date date,
  end_date date,
  status text not null default 'draft'
    check (status in ('draft', 'active', 'paused', 'completed')),
  notes text not null default '',
  created_by text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists live.contacts (
  id text primary key,
  name text not null,
  company text not null default '',
  email text not null default '',
  phone text not null default '',
  status text not null default 'prospect' check (status in ('prospect', 'client', 'inactive')),
  pipeline_stage text not null default 'new'
    check (pipeline_stage in ('new', 'contacted', 'qualified', 'estimate', 'won', 'lost')),
  campaign_id text references live.campaigns(id) on delete set null,
  notes text not null default '',
  created_by text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists sandbox.contacts (
  id text primary key,
  name text not null,
  company text not null default '',
  email text not null default '',
  phone text not null default '',
  status text not null default 'prospect' check (status in ('prospect', 'client', 'inactive')),
  pipeline_stage text not null default 'new'
    check (pipeline_stage in ('new', 'contacted', 'qualified', 'estimate', 'won', 'lost')),
  campaign_id text references sandbox.campaigns(id) on delete set null,
  notes text not null default '',
  created_by text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists live.projects (
  id text primary key,
  name text not null,
  contact_id text references live.contacts(id) on delete set null,
  template_id text references public.workflow_templates(id) on delete set null,
  status text not null default 'active'
    check (status in ('active', 'on_hold', 'completed')),
  address text not null default '',
  notes text not null default '',
  created_by text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists sandbox.projects (
  id text primary key,
  name text not null,
  contact_id text references sandbox.contacts(id) on delete set null,
  template_id text references public.workflow_templates(id) on delete set null,
  status text not null default 'active'
    check (status in ('active', 'on_hold', 'completed')),
  address text not null default '',
  notes text not null default '',
  created_by text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists live.project_stages (
  id text primary key,
  project_id text not null references live.projects(id) on delete cascade,
  name text not null,
  sort_order int not null,
  status text not null default 'pending'
    check (status in ('pending', 'active', 'done')),
  checklist text not null default '',
  completed_at timestamptz
);

create table if not exists sandbox.project_stages (
  id text primary key,
  project_id text not null references sandbox.projects(id) on delete cascade,
  name text not null,
  sort_order int not null,
  status text not null default 'pending'
    check (status in ('pending', 'active', 'done')),
  checklist text not null default '',
  completed_at timestamptz
);

create table if not exists live.follow_ups (
  id text primary key,
  contact_id text references live.contacts(id) on delete cascade,
  project_id text references live.projects(id) on delete cascade,
  title text not null,
  due_at date,
  status text not null default 'open' check (status in ('open', 'done')),
  created_by text not null default '',
  created_at timestamptz not null default now(),
  check (contact_id is not null or project_id is not null)
);

create table if not exists sandbox.follow_ups (
  id text primary key,
  contact_id text references sandbox.contacts(id) on delete cascade,
  project_id text references sandbox.projects(id) on delete cascade,
  title text not null,
  due_at date,
  status text not null default 'open' check (status in ('open', 'done')),
  created_by text not null default '',
  created_at timestamptz not null default now(),
  check (contact_id is not null or project_id is not null)
);

create table if not exists live.contact_interactions (
  id text primary key,
  contact_id text not null references live.contacts(id) on delete cascade,
  type text not null
    check (type in ('call', 'email', 'note', 'meeting')),
  occurred_at timestamptz not null default now(),
  summary text not null default '',
  created_by text not null default '',
  created_at timestamptz not null default now()
);

create table if not exists sandbox.contact_interactions (
  id text primary key,
  contact_id text not null references sandbox.contacts(id) on delete cascade,
  type text not null
    check (type in ('call', 'email', 'note', 'meeting')),
  occurred_at timestamptz not null default now(),
  summary text not null default '',
  created_by text not null default '',
  created_at timestamptz not null default now()
);

create index if not exists live_contacts_pipeline_idx on live.contacts (pipeline_stage);
create index if not exists live_contacts_status_idx on live.contacts (status);
create index if not exists live_contacts_campaign_idx on live.contacts (campaign_id);
create index if not exists live_projects_status_idx on live.projects (status);
create index if not exists live_project_stages_project_idx on live.project_stages (project_id, sort_order);
create index if not exists live_follow_ups_open_idx on live.follow_ups (status, due_at);
create index if not exists live_contact_interactions_contact_idx
  on live.contact_interactions (contact_id, occurred_at desc);

create index if not exists sandbox_contacts_pipeline_idx on sandbox.contacts (pipeline_stage);
create index if not exists sandbox_contacts_status_idx on sandbox.contacts (status);
create index if not exists sandbox_contacts_campaign_idx on sandbox.contacts (campaign_id);
create index if not exists sandbox_projects_status_idx on sandbox.projects (status);
create index if not exists sandbox_project_stages_project_idx on sandbox.project_stages (project_id, sort_order);
create index if not exists sandbox_follow_ups_open_idx on sandbox.follow_ups (status, due_at);
create index if not exists sandbox_contact_interactions_contact_idx
  on sandbox.contact_interactions (contact_id, occurred_at desc);

-- ---- migrate existing public rows (idempotent via not exists) ----

insert into live.campaigns (
  id, name, channel, budget, start_date, end_date, status, notes, created_by, created_at, updated_at
)
select id, name, channel, budget, start_date, end_date, status, notes, created_by, created_at, updated_at
from public.campaigns
where environment = 'live'
  and not exists (select 1 from live.campaigns x where x.id = public.campaigns.id);

insert into sandbox.campaigns (
  id, name, channel, budget, start_date, end_date, status, notes, created_by, created_at, updated_at
)
select id, name, channel, budget, start_date, end_date, status, notes, created_by, created_at, updated_at
from public.campaigns
where environment = 'sandbox'
  and not exists (select 1 from sandbox.campaigns x where x.id = public.campaigns.id);

insert into live.contacts (
  id, name, company, email, phone, status, pipeline_stage, campaign_id, notes, created_by, created_at, updated_at
)
select id, name, company, email, phone, status, pipeline_stage, campaign_id, notes, created_by, created_at, updated_at
from public.contacts
where environment = 'live'
  and not exists (select 1 from live.contacts x where x.id = public.contacts.id);

insert into sandbox.contacts (
  id, name, company, email, phone, status, pipeline_stage, campaign_id, notes, created_by, created_at, updated_at
)
select id, name, company, email, phone, status, pipeline_stage, campaign_id, notes, created_by, created_at, updated_at
from public.contacts
where environment = 'sandbox'
  and not exists (select 1 from sandbox.contacts x where x.id = public.contacts.id);

insert into live.projects (
  id, name, contact_id, template_id, status, address, notes, created_by, created_at, updated_at
)
select id, name, contact_id, template_id, status, address, notes, created_by, created_at, updated_at
from public.projects
where environment = 'live'
  and not exists (select 1 from live.projects x where x.id = public.projects.id);

insert into sandbox.projects (
  id, name, contact_id, template_id, status, address, notes, created_by, created_at, updated_at
)
select id, name, contact_id, template_id, status, address, notes, created_by, created_at, updated_at
from public.projects
where environment = 'sandbox'
  and not exists (select 1 from sandbox.projects x where x.id = public.projects.id);

insert into live.project_stages (
  id, project_id, name, sort_order, status, checklist, completed_at
)
select ps.id, ps.project_id, ps.name, ps.sort_order, ps.status, ps.checklist, ps.completed_at
from public.project_stages ps
inner join public.projects p on p.id = ps.project_id
where p.environment = 'live'
  and not exists (select 1 from live.project_stages x where x.id = ps.id);

insert into sandbox.project_stages (
  id, project_id, name, sort_order, status, checklist, completed_at
)
select ps.id, ps.project_id, ps.name, ps.sort_order, ps.status, ps.checklist, ps.completed_at
from public.project_stages ps
inner join public.projects p on p.id = ps.project_id
where p.environment = 'sandbox'
  and not exists (select 1 from sandbox.project_stages x where x.id = ps.id);

insert into live.follow_ups (
  id, contact_id, project_id, title, due_at, status, created_by, created_at
)
select id, contact_id, project_id, title, due_at, status, created_by, created_at
from public.follow_ups
where environment = 'live'
  and not exists (select 1 from live.follow_ups x where x.id = public.follow_ups.id);

insert into sandbox.follow_ups (
  id, contact_id, project_id, title, due_at, status, created_by, created_at
)
select id, contact_id, project_id, title, due_at, status, created_by, created_at
from public.follow_ups
where environment = 'sandbox'
  and not exists (select 1 from sandbox.follow_ups x where x.id = public.follow_ups.id);

insert into live.contact_interactions (
  id, contact_id, type, occurred_at, summary, created_by, created_at
)
select i.id, i.contact_id, i.type, i.occurred_at, i.summary, i.created_by, i.created_at
from public.contact_interactions i
inner join public.contacts c on c.id = i.contact_id
where c.environment = 'live'
  and not exists (select 1 from live.contact_interactions x where x.id = i.id);

insert into sandbox.contact_interactions (
  id, contact_id, type, occurred_at, summary, created_by, created_at
)
select i.id, i.contact_id, i.type, i.occurred_at, i.summary, i.created_by, i.created_at
from public.contact_interactions i
inner join public.contacts c on c.id = i.contact_id
where c.environment = 'sandbox'
  and not exists (select 1 from sandbox.contact_interactions x where x.id = i.id);

-- Drop legacy public env-scoped tables (children first).
drop table if exists public.contact_interactions;
drop table if exists public.follow_ups;
drop table if exists public.project_stages;
drop table if exists public.projects;
drop table if exists public.contacts;
drop table if exists public.campaigns;
