-- Scope transactional data by workspace environment (live | sandbox).
-- Existing rows keep the column default and become live.
-- workflow_templates and integrations stay shared across environments.

alter table campaigns
  add column if not exists environment text not null default 'live'
    check (environment in ('live', 'sandbox'));

alter table contacts
  add column if not exists environment text not null default 'live'
    check (environment in ('live', 'sandbox'));

alter table projects
  add column if not exists environment text not null default 'live'
    check (environment in ('live', 'sandbox'));

alter table follow_ups
  add column if not exists environment text not null default 'live'
    check (environment in ('live', 'sandbox'));

create index if not exists campaigns_environment_idx on campaigns (environment);
create index if not exists contacts_environment_idx on contacts (environment);
create index if not exists projects_environment_idx on projects (environment);
create index if not exists follow_ups_environment_idx on follow_ups (environment, status);
