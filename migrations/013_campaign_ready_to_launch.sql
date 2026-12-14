-- Add Ready to launch status for campaign kickoff locking + auto-start.
-- Live and sandbox stay mirrored. Drops every status CHECK on campaigns,
-- then re-adds one that includes ready_to_launch.
-- (Postgres stores `check (status in (...))` as `status = ANY (ARRAY[...])`.)

do $$
declare
  conname text;
begin
  for conname in
    select c.conname
    from pg_constraint c
    join pg_class t on c.conrelid = t.oid
    join pg_namespace n on t.relnamespace = n.oid
    where n.nspname = 'live'
      and t.relname = 'campaigns'
      and c.contype = 'c'
      and pg_get_constraintdef(c.oid) ~* 'status'
      and pg_get_constraintdef(c.oid) !~* 'end_date'
  loop
    execute format('alter table live.campaigns drop constraint %I', conname);
  end loop;
end $$;

alter table live.campaigns
  add constraint live_campaigns_status_check
  check (status in ('draft', 'ready_to_launch', 'active', 'paused', 'completed'));

do $$
declare
  conname text;
begin
  for conname in
    select c.conname
    from pg_constraint c
    join pg_class t on c.conrelid = t.oid
    join pg_namespace n on t.relnamespace = n.oid
    where n.nspname = 'sandbox'
      and t.relname = 'campaigns'
      and c.contype = 'c'
      and pg_get_constraintdef(c.oid) ~* 'status'
      and pg_get_constraintdef(c.oid) !~* 'end_date'
  loop
    execute format('alter table sandbox.campaigns drop constraint %I', conname);
  end loop;
end $$;

alter table sandbox.campaigns
  add constraint sandbox_campaigns_status_check
  check (status in ('draft', 'ready_to_launch', 'active', 'paused', 'completed'));
