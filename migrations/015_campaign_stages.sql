-- Campaign stage workflow (mirrors project_stages UX).
-- Four fixed stages: Define → Audience & communications → In flight →
-- Closeout & monitoring. Live + sandbox stay mirrored.
-- Replaces Ready-to-launch / status-dropdown-centric kickoff.
-- Stage rows for existing campaigns are backfilled by ensureCampaignStages.

-- ---- campaign_stages ----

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

-- ---- status model: planning | active | monitoring ----
-- Drop legacy CHECKs first, then remap values, then install new CHECKs.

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
      and t.relname = 'campaigns'
      and c.contype = 'c'
      and pg_get_constraintdef(c.oid) ~* 'status'
      and pg_get_constraintdef(c.oid) !~* 'end_date'
  loop
    execute format(
      'alter table %I.campaigns drop constraint %I',
      r.schema_name,
      r.conname
    );
  end loop;
end $$;

alter table live.campaigns
  alter column status set default 'planning';
alter table sandbox.campaigns
  alter column status set default 'planning';

update live.campaigns set status = 'planning'
  where status in ('draft', 'ready_to_launch', 'planning');
update live.campaigns set status = 'active'
  where status in ('active', 'paused');
update live.campaigns set status = 'monitoring'
  where status in ('completed', 'monitoring');

update sandbox.campaigns set status = 'planning'
  where status in ('draft', 'ready_to_launch', 'planning');
update sandbox.campaigns set status = 'active'
  where status in ('active', 'paused');
update sandbox.campaigns set status = 'monitoring'
  where status in ('completed', 'monitoring');

-- Any unexpected leftover status falls back to planning.
update live.campaigns set status = 'planning'
  where status not in ('planning', 'active', 'monitoring');
update sandbox.campaigns set status = 'planning'
  where status not in ('planning', 'active', 'monitoring');

alter table live.campaigns
  drop constraint if exists live_campaigns_status_check;
alter table sandbox.campaigns
  drop constraint if exists sandbox_campaigns_status_check;

alter table live.campaigns
  add constraint live_campaigns_status_check
  check (status in ('planning', 'active', 'monitoring'));
alter table sandbox.campaigns
  add constraint sandbox_campaigns_status_check
  check (status in ('planning', 'active', 'monitoring'));
