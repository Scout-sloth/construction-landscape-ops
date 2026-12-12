create table if not exists campaigns (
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

create table if not exists contacts (
  id text primary key,
  name text not null,
  company text not null default '',
  email text not null default '',
  phone text not null default '',
  status text not null default 'prospect' check (status in ('prospect', 'client', 'inactive')),
  pipeline_stage text not null default 'new'
    check (pipeline_stage in ('new', 'contacted', 'qualified', 'estimate', 'won', 'lost')),
  campaign_id text references campaigns(id) on delete set null,
  notes text not null default '',
  created_by text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists workflow_templates (
  id text primary key,
  name text not null,
  trade text not null check (trade in ('construction', 'landscaping')),
  description text not null default '',
  created_at timestamptz not null default now()
);

create table if not exists workflow_template_stages (
  id text primary key,
  template_id text not null references workflow_templates(id) on delete cascade,
  name text not null,
  sort_order int not null,
  checklist text not null default ''
);

create table if not exists projects (
  id text primary key,
  name text not null,
  contact_id text references contacts(id) on delete set null,
  template_id text references workflow_templates(id) on delete set null,
  status text not null default 'active'
    check (status in ('active', 'on_hold', 'completed')),
  address text not null default '',
  notes text not null default '',
  created_by text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists project_stages (
  id text primary key,
  project_id text not null references projects(id) on delete cascade,
  name text not null,
  sort_order int not null,
  status text not null default 'pending'
    check (status in ('pending', 'active', 'done')),
  checklist text not null default '',
  completed_at timestamptz
);

create table if not exists follow_ups (
  id text primary key,
  contact_id text references contacts(id) on delete cascade,
  project_id text references projects(id) on delete cascade,
  title text not null,
  due_at date,
  status text not null default 'open' check (status in ('open', 'done')),
  created_by text not null default '',
  created_at timestamptz not null default now(),
  check (contact_id is not null or project_id is not null)
);

create table if not exists integrations (
  id text primary key,
  key text not null unique check (key in ('email', 'sms', 'sharepoint')),
  name text not null,
  status text not null default 'coming_later' check (status in ('coming_later', 'stub')),
  description text not null default '',
  updated_at timestamptz not null default now()
);

create index if not exists contacts_pipeline_idx on contacts (pipeline_stage);
create index if not exists contacts_status_idx on contacts (status);
create index if not exists contacts_campaign_idx on contacts (campaign_id);
create index if not exists projects_status_idx on projects (status);
create index if not exists project_stages_project_idx on project_stages (project_id, sort_order);
create index if not exists follow_ups_open_idx on follow_ups (status, due_at);
