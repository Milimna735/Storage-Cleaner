-- Storage Cleaner: upgrade for version 4 (cleanup history and protection rules)
-- Run this ONCE in the Supabase SQL Editor if you already ran the earlier schema.sql. It only adds new tables and leaves your data alone.

-- Every cleanup the user approves, so Restore still works after a restart or log-out, and there is an audit trail.
create table if not exists public.cleanup_runs (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null references auth.users(id) on delete cascade,
  file_count  integer not null default 0,
  total_bytes bigint not null default 0,
  created_at  timestamptz not null default now()
);
create table if not exists public.cleanup_items (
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
create index if not exists cleanup_items_user_file_idx on public.cleanup_items (user_id, drive_file_id);
create index if not exists cleanup_items_run_idx on public.cleanup_items (run_id);

-- Folders the owner marked "never touch", and extra words that send a file to review.
create table if not exists public.protection_rules (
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
