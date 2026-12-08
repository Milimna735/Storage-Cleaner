-- Storage Cleaner: accounts, Google Drive connections, cleanup history and protection rules (Supabase / Postgres)
-- Starting fresh? Run this whole file once. Already ran an older version? Run upgrade_v4.sql instead.
-- How to run: Supabase dashboard > SQL Editor > New query > paste this file > Run.
-- Passwords are NOT stored here. Supabase Auth keeps them (hashed) in its own auth.users table.

create table public.profiles (
  id                uuid primary key references auth.users(id) on delete cascade,
  username          text not null unique check (username ~ '^[a-z0-9_]{3,20}$'),
  email             text not null,
  full_name         text,
  business_name     text,
  business_type     text,
  phone             text,
  storage_plan_gb   numeric check (storage_plan_gb is null or storage_plan_gb >= 0),
  onboarding_step   text not null default 'profile' check (onboarding_step in ('profile','drive','done')),
  accepted_terms_at timestamptz,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now()
);

-- One Google Drive connection per user. The refresh token is encrypted by the server before it is saved.
create table public.drive_connections (
  id                      uuid primary key default gen_random_uuid(),
  user_id                 uuid not null references auth.users(id) on delete cascade,
  provider                text not null default 'google_drive' check (provider in ('google_drive')),
  encrypted_refresh_token text not null,
  connected_at            timestamptz not null default now(),
  updated_at              timestamptz not null default now(),
  unique (user_id, provider)
);

-- Locked down: Row Level Security is on and there are no policies, so browsers can never read these tables.
-- Only your server, using the secret key, can.
alter table public.profiles enable row level security;
alter table public.drive_connections enable row level security;
revoke all on public.profiles from anon, authenticated;
revoke all on public.drive_connections from anon, authenticated;
grant select, insert, update, delete on public.profiles to service_role;
grant select, insert, update, delete on public.drive_connections to service_role;

-- Every cleanup the user approves, so Restore still works after a restart or log-out, and there is an audit trail.
create table public.cleanup_runs (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null references auth.users(id) on delete cascade,
  file_count  integer not null default 0,
  total_bytes bigint not null default 0,
  created_at  timestamptz not null default now()
);
create table public.cleanup_items (
  id            uuid primary key default gen_random_uuid(),
  run_id        uuid not null references public.cleanup_runs(id) on delete cascade,
  user_id       uuid not null references auth.users(id) on delete cascade,
  drive_file_id text not null,
  path          text not null,
  size_bytes    bigint not null default 0,
  status        text not null default 'trashed' check (status in ('trashed','restored')),
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);
create index cleanup_items_user_file_idx on public.cleanup_items (user_id, drive_file_id);
create index cleanup_items_run_idx on public.cleanup_items (run_id);

-- Folders the owner marked "never touch", and extra words that send a file to review.
create table public.protection_rules (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null references auth.users(id) on delete cascade,
  kind       text not null check (kind in ('folder','keyword')),
  value      text not null check (char_length(value) between 1 and 60),
  created_at timestamptz not null default now(),
  unique (user_id, kind, value)
);

alter table public.cleanup_runs enable row level security;
alter table public.cleanup_items enable row level security;
alter table public.protection_rules enable row level security;
revoke all on public.cleanup_runs, public.cleanup_items, public.protection_rules from anon, authenticated;
grant select, insert, update, delete on public.cleanup_runs, public.cleanup_items, public.protection_rules to service_role;
