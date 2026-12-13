-- Campaign lifecycle: multi-channel outreach, schedule date, metrics, templates.
-- Applies to live + sandbox campaign tables; templates stay shared in public.

-- ---- shared campaign templates ----

create table if not exists public.campaign_templates (
  id text primary key,
  name text not null,
  channels text[] not null default '{email}',
  budget numeric(12, 2) not null default 0,
  notes text not null default '',
  message_subject text not null default '',
  message_body text not null default '',
  created_by text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- ---- live campaigns: new columns ----

alter table live.campaigns
  add column if not exists channels text[] not null default '{email}';

alter table live.campaigns
  add column if not exists outreach_scheduled_on date;

alter table live.campaigns
  add column if not exists emails_sent int not null default 0;

alter table live.campaigns
  add column if not exists responses_received int not null default 0;

alter table live.campaigns
  add column if not exists message_subject text not null default '';

alter table live.campaigns
  add column if not exists message_body text not null default '';

-- Backfill channels from legacy single channel when present; email is the working MVP channel.
do $$
begin
  if exists (
    select 1
    from information_schema.columns
    where table_schema = 'live'
      and table_name = 'campaigns'
      and column_name = 'channel'
  ) then
    update live.campaigns
    set channels = case
      when channel = 'direct_mail' then array['email']::text[]
      else array['email']::text[]
    end
    where channels = '{email}' or cardinality(channels) = 0 or channels is null;
    alter table live.campaigns drop column channel;
  end if;
end $$;

-- ---- sandbox campaigns: new columns ----

alter table sandbox.campaigns
  add column if not exists channels text[] not null default '{email}';

alter table sandbox.campaigns
  add column if not exists outreach_scheduled_on date;

alter table sandbox.campaigns
  add column if not exists emails_sent int not null default 0;

alter table sandbox.campaigns
  add column if not exists responses_received int not null default 0;

alter table sandbox.campaigns
  add column if not exists message_subject text not null default '';

alter table sandbox.campaigns
  add column if not exists message_body text not null default '';

do $$
begin
  if exists (
    select 1
    from information_schema.columns
    where table_schema = 'sandbox'
      and table_name = 'campaigns'
      and column_name = 'channel'
  ) then
    update sandbox.campaigns
    set channels = array['email']::text[]
    where channels = '{email}' or cardinality(channels) = 0 or channels is null;
    alter table sandbox.campaigns drop column channel;
  end if;
end $$;

-- ---- response log (per environment) ----

create table if not exists live.campaign_responses (
  id text primary key,
  campaign_id text not null references live.campaigns(id) on delete cascade,
  contact_id text references live.contacts(id) on delete set null,
  note text not null default '',
  recorded_by text not null default '',
  recorded_at timestamptz not null default now()
);

create table if not exists sandbox.campaign_responses (
  id text primary key,
  campaign_id text not null references sandbox.campaigns(id) on delete cascade,
  contact_id text references sandbox.contacts(id) on delete set null,
  note text not null default '',
  recorded_by text not null default '',
  recorded_at timestamptz not null default now()
);

create index if not exists live_campaign_responses_campaign_idx
  on live.campaign_responses (campaign_id, recorded_at desc);

create index if not exists sandbox_campaign_responses_campaign_idx
  on sandbox.campaign_responses (campaign_id, recorded_at desc);
