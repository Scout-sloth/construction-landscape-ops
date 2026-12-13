-- Scheduled campaign outreaches: channel + message rows that can be dated.
-- Adding an asset template to a campaign creates one of these (not just a link).

create table if not exists live.campaign_outreaches (
  id text primary key,
  campaign_id text not null references live.campaigns(id) on delete cascade,
  asset_id text references public.assets(id) on delete set null,
  channel text not null,
  name text not null default '',
  subject text not null default '',
  body text not null default '',
  scheduled_on date,
  sort_order int not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint live_campaign_outreaches_channel_nonempty
    check (char_length(trim(channel)) > 0)
);

create table if not exists sandbox.campaign_outreaches (
  id text primary key,
  campaign_id text not null references sandbox.campaigns(id) on delete cascade,
  asset_id text references public.assets(id) on delete set null,
  channel text not null,
  name text not null default '',
  subject text not null default '',
  body text not null default '',
  scheduled_on date,
  sort_order int not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint sandbox_campaign_outreaches_channel_nonempty
    check (char_length(trim(channel)) > 0)
);

create index if not exists live_campaign_outreaches_campaign_idx
  on live.campaign_outreaches (campaign_id, sort_order, scheduled_on, created_at);

create index if not exists sandbox_campaign_outreaches_campaign_idx
  on sandbox.campaign_outreaches (campaign_id, sort_order, scheduled_on, created_at);
