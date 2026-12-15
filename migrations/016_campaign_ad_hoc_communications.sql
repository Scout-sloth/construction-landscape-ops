-- Distinguish scheduled vs ad hoc campaign communications, and track send
-- attempts. Ad hoc compose/send is gated to In flight in application code.
-- Recipient groups remain placeholder-sourced; send resolves emails when
-- available, otherwise records blocked_placeholder without blocking UX.

alter table live.campaign_communications
  add column if not exists intent text not null default 'scheduled';
alter table sandbox.campaign_communications
  add column if not exists intent text not null default 'scheduled';

alter table live.campaign_communications
  add column if not exists send_status text not null default 'planned';
alter table sandbox.campaign_communications
  add column if not exists send_status text not null default 'planned';

alter table live.campaign_communications
  add column if not exists sent_at timestamptz;
alter table sandbox.campaign_communications
  add column if not exists sent_at timestamptz;

alter table live.campaign_communications
  add column if not exists send_result text not null default '';
alter table sandbox.campaign_communications
  add column if not exists send_result text not null default '';

-- Backfill any legacy nulls (defensive) then install CHECKs idempotently.
update live.campaign_communications set intent = 'scheduled' where intent is null or trim(intent) = '';
update sandbox.campaign_communications set intent = 'scheduled' where intent is null or trim(intent) = '';
update live.campaign_communications set send_status = 'planned' where send_status is null or trim(send_status) = '';
update sandbox.campaign_communications set send_status = 'planned' where send_status is null or trim(send_status) = '';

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
      and t.relname = 'campaign_communications'
      and c.contype = 'c'
      and (
        pg_get_constraintdef(c.oid) ~* 'intent'
        or pg_get_constraintdef(c.oid) ~* 'send_status'
      )
  loop
    execute format(
      'alter table %I.campaign_communications drop constraint %I',
      r.schema_name,
      r.conname
    );
  end loop;
end $$;

alter table live.campaign_communications
  add constraint live_campaign_communications_intent_check
  check (intent in ('scheduled', 'ad_hoc'));
alter table sandbox.campaign_communications
  add constraint sandbox_campaign_communications_intent_check
  check (intent in ('scheduled', 'ad_hoc'));

alter table live.campaign_communications
  add constraint live_campaign_communications_send_status_check
  check (send_status in (
    'planned',
    'sent',
    'blocked_placeholder',
    'failed',
    'partial'
  ));
alter table sandbox.campaign_communications
  add constraint sandbox_campaign_communications_send_status_check
  check (send_status in (
    'planned',
    'sent',
    'blocked_placeholder',
    'failed',
    'partial'
  ));
