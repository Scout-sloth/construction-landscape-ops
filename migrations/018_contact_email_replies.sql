-- Client-mail sends and inbound replies (CRM, project, Integrations).
-- Uses the same plus-address Reply-To as campaign mail; the route id is the
-- contact_email_sends row. Live and sandbox stay mirrored.

create table if not exists live.contact_email_sends (
  id text primary key,
  contact_id text not null
    references live.contacts(id) on delete cascade,
  project_id text
    references live.projects(id) on delete set null,
  source text not null
    check (source in ('client', 'project', 'integrations')),
  subject text not null default '',
  body text not null default '',
  provider_message_id text,
  created_by text not null default '',
  sent_at timestamptz not null default now(),
  created_at timestamptz not null default now()
);

create table if not exists sandbox.contact_email_sends (
  id text primary key,
  contact_id text not null
    references sandbox.contacts(id) on delete cascade,
  project_id text
    references sandbox.projects(id) on delete set null,
  source text not null
    check (source in ('client', 'project', 'integrations')),
  subject text not null default '',
  body text not null default '',
  provider_message_id text,
  created_by text not null default '',
  sent_at timestamptz not null default now(),
  created_at timestamptz not null default now()
);

create table if not exists live.contact_email_replies (
  id text primary key,
  send_id text not null
    references live.contact_email_sends(id) on delete cascade,
  contact_id text not null
    references live.contacts(id) on delete cascade,
  replier_contact_id text
    references live.contacts(id) on delete set null,
  from_email text not null default '',
  from_name text not null default '',
  subject text not null default '',
  body text not null default '',
  source text not null default 'webhook'
    check (source in ('webhook')),
  provider_message_id text,
  occurred_at timestamptz not null default now(),
  created_by text not null default '',
  created_at timestamptz not null default now()
);

create table if not exists sandbox.contact_email_replies (
  id text primary key,
  send_id text not null
    references sandbox.contact_email_sends(id) on delete cascade,
  contact_id text not null
    references sandbox.contacts(id) on delete cascade,
  replier_contact_id text
    references sandbox.contacts(id) on delete set null,
  from_email text not null default '',
  from_name text not null default '',
  subject text not null default '',
  body text not null default '',
  source text not null default 'webhook'
    check (source in ('webhook')),
  provider_message_id text,
  occurred_at timestamptz not null default now(),
  created_by text not null default '',
  created_at timestamptz not null default now()
);

create index if not exists live_contact_email_sends_contact_idx
  on live.contact_email_sends (contact_id, sent_at desc);

create index if not exists sandbox_contact_email_sends_contact_idx
  on sandbox.contact_email_sends (contact_id, sent_at desc);

create index if not exists live_contact_email_replies_contact_idx
  on live.contact_email_replies (contact_id, occurred_at desc);

create index if not exists sandbox_contact_email_replies_contact_idx
  on sandbox.contact_email_replies (contact_id, occurred_at desc);

create index if not exists live_contact_email_replies_send_idx
  on live.contact_email_replies (send_id, occurred_at desc);

create index if not exists sandbox_contact_email_replies_send_idx
  on sandbox.contact_email_replies (send_id, occurred_at desc);

-- Idempotent webhook ingest when provider_message_id is present.
create unique index if not exists live_contact_email_replies_provider_uidx
  on live.contact_email_replies (provider_message_id)
  where provider_message_id is not null and trim(provider_message_id) <> '';

create unique index if not exists sandbox_contact_email_replies_provider_uidx
  on sandbox.contact_email_replies (provider_message_id)
  where provider_message_id is not null and trim(provider_message_id) <> '';
