-- Saved audiences (recipient groups) for campaigns: CRM picks, Excel upload, integration stubs.

create table if not exists live.audiences (
  id text primary key,
  name text not null,
  description text not null default '',
  source_kind text not null
    check (source_kind in ('manual_crm', 'excel', 'integration')),
  integration_key text,
  integration_status text
    check (
      integration_status is null
      or integration_status in ('stub', 'not_connected')
    ),
  source_meta jsonb not null default '{}'::jsonb,
  created_by text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists sandbox.audiences (
  id text primary key,
  name text not null,
  description text not null default '',
  source_kind text not null
    check (source_kind in ('manual_crm', 'excel', 'integration')),
  integration_key text,
  integration_status text
    check (
      integration_status is null
      or integration_status in ('stub', 'not_connected')
    ),
  source_meta jsonb not null default '{}'::jsonb,
  created_by text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists live_audiences_updated_idx
  on live.audiences (updated_at desc, created_at desc);

create index if not exists sandbox_audiences_updated_idx
  on sandbox.audiences (updated_at desc, created_at desc);

create table if not exists live.audience_members (
  id text primary key,
  audience_id text not null references live.audiences (id) on delete cascade,
  contact_id text references live.contacts (id) on delete set null,
  email text not null default '',
  display_name text not null default '',
  created_at timestamptz not null default now()
);

create table if not exists sandbox.audience_members (
  id text primary key,
  audience_id text not null references sandbox.audiences (id) on delete cascade,
  contact_id text references sandbox.contacts (id) on delete set null,
  email text not null default '',
  display_name text not null default '',
  created_at timestamptz not null default now()
);

create index if not exists live_audience_members_audience_idx
  on live.audience_members (audience_id, created_at);

create index if not exists sandbox_audience_members_audience_idx
  on sandbox.audience_members (audience_id, created_at);

-- Link campaign recipient groups to saved audiences (placeholder rows unchanged).

alter table live.campaign_recipient_groups
  add column if not exists audience_id text references live.audiences (id) on delete set null;

alter table sandbox.campaign_recipient_groups
  add column if not exists audience_id text references sandbox.audiences (id) on delete set null;

do $$
declare
  r record;
begin
  for r in
    select n.nspname as schema_name, c.conname
    from pg_constraint c
    join pg_class t on c.conrelid = t.oid
    join pg_namespace n on t.relnamespace = n.oid
    where n.nspname in ('live', 'sandbox')
      and t.relname = 'campaign_recipient_groups'
      and c.contype = 'c'
      and pg_get_constraintdef(c.oid) ~* 'source_kind'
  loop
    execute format(
      'alter table %I.campaign_recipient_groups drop constraint %I',
      r.schema_name,
      r.conname
    );
  end loop;
end $$;

alter table live.campaign_recipient_groups
  add constraint live_campaign_recipient_groups_source_kind_check
  check (source_kind in ('placeholder', 'audience'));

alter table sandbox.campaign_recipient_groups
  add constraint sandbox_campaign_recipient_groups_source_kind_check
  check (source_kind in ('placeholder', 'audience'));

create index if not exists live_campaign_recipient_groups_audience_idx
  on live.campaign_recipient_groups (audience_id)
  where audience_id is not null;

create index if not exists sandbox_campaign_recipient_groups_audience_idx
  on sandbox.campaign_recipient_groups (audience_id)
  where audience_id is not null;