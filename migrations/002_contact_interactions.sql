create table if not exists contact_interactions (
  id text primary key,
  contact_id text not null references contacts(id) on delete cascade,
  type text not null
    check (type in ('call', 'email', 'note', 'meeting')),
  occurred_at timestamptz not null default now(),
  summary text not null default '',
  created_by text not null default '',
  created_at timestamptz not null default now()
);

create index if not exists contact_interactions_contact_idx
  on contact_interactions (contact_id, occurred_at desc);
