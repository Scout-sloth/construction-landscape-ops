-- Fresh campaigns after 011_drop_campaigns (do not resurrect old tables by
-- rewriting prior migrations). Live and sandbox stay mirrored.
-- Model: timed campaign + planned communications (asset-backed, channel
-- extensible; email first) + placeholder recipient groups (no real sourcing).

-- ---- campaigns ----

create table if not exists live.campaigns (
  id text primary key,
  name text not null,
  status text not null default 'draft'
    check (status in ('draft', 'ready_to_launch', 'active', 'paused', 'completed')),
  start_date date,
  end_date date,
  notes text not null default '',
  created_by text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint live_campaigns_date_range check (
    end_date is null or start_date is null or end_date >= start_date
  )
);

create table if not exists sandbox.campaigns (
  id text primary key,
  name text not null,
  status text not null default 'draft'
    check (status in ('draft', 'ready_to_launch', 'active', 'paused', 'completed')),
  start_date date,
  end_date date,
  notes text not null default '',
  created_by text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint sandbox_campaigns_date_range check (
    end_date is null or start_date is null or end_date >= start_date
  )
);

create index if not exists live_campaigns_status_dates_idx
  on live.campaigns (status, start_date, end_date);

create index if not exists sandbox_campaigns_status_dates_idx
  on sandbox.campaigns (status, start_date, end_date);

create index if not exists live_campaigns_updated_idx
  on live.campaigns (updated_at desc);

create index if not exists sandbox_campaigns_updated_idx
  on sandbox.campaigns (updated_at desc);

-- ---- planned communications (from assets; channel extensible) ----

create table if not exists live.campaign_communications (
  id text primary key,
  campaign_id text not null references live.campaigns(id) on delete cascade,
  asset_id text references public.assets(id) on delete set null,
  channel text not null default 'email',
  name text not null default '',
  subject text not null default '',
  body text not null default '',
  scheduled_on date,
  sort_order int not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint live_campaign_communications_channel_nonempty
    check (char_length(trim(channel)) > 0)
);

create table if not exists sandbox.campaign_communications (
  id text primary key,
  campaign_id text not null references sandbox.campaigns(id) on delete cascade,
  asset_id text references public.assets(id) on delete set null,
  channel text not null default 'email',
  name text not null default '',
  subject text not null default '',
  body text not null default '',
  scheduled_on date,
  sort_order int not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint sandbox_campaign_communications_channel_nonempty
    check (char_length(trim(channel)) > 0)
);

create index if not exists live_campaign_communications_campaign_idx
  on live.campaign_communications (campaign_id, sort_order, scheduled_on, created_at);

create index if not exists sandbox_campaign_communications_campaign_idx
  on sandbox.campaign_communications (campaign_id, sort_order, scheduled_on, created_at);

-- ---- recipient groups (placeholder sourcing only for now) ----

create table if not exists live.campaign_recipient_groups (
  id text primary key,
  campaign_id text not null references live.campaigns(id) on delete cascade,
  name text not null,
  description text not null default '',
  source_kind text not null default 'placeholder'
    check (source_kind = 'placeholder'),
  sort_order int not null default 0,
  created_at timestamptz not null default now()
);

create table if not exists sandbox.campaign_recipient_groups (
  id text primary key,
  campaign_id text not null references sandbox.campaigns(id) on delete cascade,
  name text not null,
  description text not null default '',
  source_kind text not null default 'placeholder'
    check (source_kind = 'placeholder'),
  sort_order int not null default 0,
  created_at timestamptz not null default now()
);

create index if not exists live_campaign_recipient_groups_campaign_idx
  on live.campaign_recipient_groups (campaign_id, sort_order, created_at);

create index if not exists sandbox_campaign_recipient_groups_campaign_idx
  on sandbox.campaign_recipient_groups (campaign_id, sort_order, created_at);
