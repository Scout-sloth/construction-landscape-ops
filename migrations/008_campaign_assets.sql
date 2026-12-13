-- Configurable campaign assets (email, SMS, flyer, extensible).
-- Library is shared in public (same pattern as campaign_templates).
-- Campaign ↔ asset links are env-scoped so live/sandbox campaigns pick independently.

-- ---- shared asset library ----

create table if not exists public.assets (
  id text primary key,
  name text not null,
  asset_type text not null,
  subject text not null default '',
  body text not null default '',
  metadata jsonb not null default '{}'::jsonb,
  notes text not null default '',
  created_by text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint assets_type_nonempty check (char_length(trim(asset_type)) > 0)
);

create index if not exists assets_type_updated_idx
  on public.assets (asset_type, updated_at desc);

create index if not exists assets_updated_idx
  on public.assets (updated_at desc);

-- ---- live / sandbox campaign asset links ----

create table if not exists live.campaign_assets (
  id text primary key,
  campaign_id text not null references live.campaigns(id) on delete cascade,
  asset_id text not null references public.assets(id) on delete cascade,
  sort_order int not null default 0,
  created_at timestamptz not null default now(),
  unique (campaign_id, asset_id)
);

create table if not exists sandbox.campaign_assets (
  id text primary key,
  campaign_id text not null references sandbox.campaigns(id) on delete cascade,
  asset_id text not null references public.assets(id) on delete cascade,
  sort_order int not null default 0,
  created_at timestamptz not null default now(),
  unique (campaign_id, asset_id)
);

create index if not exists live_campaign_assets_campaign_idx
  on live.campaign_assets (campaign_id, sort_order, created_at);

create index if not exists sandbox_campaign_assets_campaign_idx
  on sandbox.campaign_assets (campaign_id, sort_order, created_at);
