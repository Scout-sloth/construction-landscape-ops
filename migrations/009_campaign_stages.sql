-- Campaign stage workflow (mirrors project_stages UX).
-- Fixed five-stage lifecycle for live + sandbox campaigns.
-- Existing campaigns are backfilled by the app (ensureCampaignStages).

create table if not exists live.campaign_stages (
  id text primary key,
  campaign_id text not null references live.campaigns(id) on delete cascade,
  stage_key text not null,
  name text not null,
  sort_order int not null,
  status text not null default 'pending'
    check (status in ('pending', 'active', 'done')),
  checklist text not null default '',
  completed_at timestamptz,
  unique (campaign_id, stage_key)
);

create table if not exists sandbox.campaign_stages (
  id text primary key,
  campaign_id text not null references sandbox.campaigns(id) on delete cascade,
  stage_key text not null,
  name text not null,
  sort_order int not null,
  status text not null default 'pending'
    check (status in ('pending', 'active', 'done')),
  checklist text not null default '',
  completed_at timestamptz,
  unique (campaign_id, stage_key)
);

create index if not exists live_campaign_stages_campaign_idx
  on live.campaign_stages (campaign_id, sort_order);

create index if not exists sandbox_campaign_stages_campaign_idx
  on sandbox.campaign_stages (campaign_id, sort_order);
