-- Local username/password users with Prod/live (role owner) and Dev/sandbox roles.

create table if not exists users (
  id text primary key,
  username text not null unique,
  password_hash text not null,
  role text not null check (role in ('owner', 'dev')),
  display_name text not null,
  created_at timestamptz not null default now()
);

create index if not exists users_username_idx on users (username);
