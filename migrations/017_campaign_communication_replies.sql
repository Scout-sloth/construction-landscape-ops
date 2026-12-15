-- Campaign communication replies (inbound / manual log). Nested under a
-- communication for In flight / Closeout monitoring. Live and sandbox mirrored.

create table if not exists live.campaign_communication_replies (
  id text primary key,
  communication_id text not null
    references live.campaign_communications(id) on delete cascade,
  campaign_id text not null
    references live.campaigns(id) on delete cascade,
  contact_id text
    references live.contacts(id) on delete set null,
  from_email text not null default '',
  from_name text not null default '',
  subject text not null default '',
  body text not null default '',
  source text not null default 'manual'
    check (source in ('manual', 'webhook')),
  provider_message_id text,
  occurred_at timestamptz not null default now(),
  created_by text not null default '',
  created_at timestamptz not null default now()
);

create table if not exists sandbox.campaign_communication_replies (
  id text primary key,
  communication_id text not null
    references sandbox.campaign_communications(id) on delete cascade,
  campaign_id text not null
    references sandbox.campaigns(id) on delete cascade,
  contact_id text
    references sandbox.contacts(id) on delete set null,
  from_email text not null default '',
  from_name text not null default '',
  subject text not null default '',
  body text not null default '',
  source text not null default 'manual'
    check (source in ('manual', 'webhook')),
  provider_message_id text,
  occurred_at timestamptz not null default now(),
  created_by text not null default '',
  created_at timestamptz not null default now()
);

create index if not exists live_campaign_communication_replies_comm_idx
  on live.campaign_communication_replies (communication_id, occurred_at desc);

create index if not exists sandbox_campaign_communication_replies_comm_idx
  on sandbox.campaign_communication_replies (communication_id, occurred_at desc);

create index if not exists live_campaign_communication_replies_campaign_idx
  on live.campaign_communication_replies (campaign_id, occurred_at desc);

create index if not exists sandbox_campaign_communication_replies_campaign_idx
  on sandbox.campaign_communication_replies (campaign_id, occurred_at desc);

-- Idempotent webhook ingest when provider_message_id is present.
create unique index if not exists live_campaign_communication_replies_provider_uidx
  on live.campaign_communication_replies (provider_message_id)
  where provider_message_id is not null and trim(provider_message_id) <> '';

create unique index if not exists sandbox_campaign_communication_replies_provider_uidx
  on sandbox.campaign_communication_replies (provider_message_id)
  where provider_message_id is not null and trim(provider_message_id) <> '';
