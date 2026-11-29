-- ============================================================================
-- FormGate — Supabase (PostgreSQL) Database Schema
-- ============================================================================
-- HOW TO RUN THIS FILE:
-- 1. Open your Supabase Dashboard -> SQL Editor (left sidebar).
-- 2. Click "New query".
-- 3. Paste the entire contents of this file and click "Run".
--
-- It is safe to re-run this script if needed (it uses IF NOT EXISTS).
-- ============================================================================

-- 1. SITES TABLE
-- Each website that sends forms to FormGate gets one row here.
-- Designed to support your own websites today AND multiple users in the future.
create table if not exists public.sites (
  id uuid primary key default gen_random_uuid(),
  public_key text not null unique,
  name text not null,
  allowed_origins text[] not null default '{}',
  notification_email text,
  monthly_limit integer not null default 500 check (monthly_limit > 0),
  is_active boolean not null default true,
  owner_id uuid, -- Reserved for future Admin Dashboard user accounts
  created_at timestamptz not null default now()
);

-- 2. SUBMISSIONS TABLE
-- Stores every valid, bot-checked contact form message.
create table if not exists public.submissions (
  id uuid primary key default gen_random_uuid(),
  site_id uuid not null references public.sites(id) on delete cascade,
  sender_name text not null,
  sender_email text not null,
  subject text not null,
  message text not null,
  extra_fields jsonb not null default '{}'::jsonb,
  status text not null default 'new' check (status in ('new', 'read', 'archived', 'spam')),
  ip_hash text not null,
  origin text,
  email_sent boolean not null default false,
  created_at timestamptz not null default now()
);

-- 3. INDEXES (make rate-limit checks and dashboard queries super fast)
create index if not exists idx_submissions_rate_limit
  on public.submissions (ip_hash, created_at desc);

create index if not exists idx_submissions_site_created
  on public.submissions (site_id, created_at desc);

-- 4. ROW LEVEL SECURITY (RLS) & SERVER PERMISSIONS
-- Turning on RLS with NO public policies means nobody on the public internet
-- can read or modify your tables directly.
alter table public.sites enable row level security;
alter table public.submissions enable row level security;

-- Explicitly grant your backend's `service_role` permission to read/write these tables.
-- (Public `anon` visitors still have ZERO access.)
grant usage on schema public to service_role;
grant select, insert, update, delete on public.sites to service_role;
grant select, insert, update, delete on public.submissions to service_role;

-- 5. STARTER DEMO SITE
-- Registers your first website ("demo-site") so local testing and GitHub Pages
-- work right away. You can add more sites later with another INSERT statement
-- (or via the Admin Dashboard in Phase 2).
insert into public.sites (public_key, name, allowed_origins)
values (
  'demo-site',
  'FormGate Demo Site',
  array[
    'http://localhost:3000',
    'http://127.0.0.1:3000',
    'http://localhost:5500',
    'http://127.0.0.1:5500',
    'http://localhost:8080',
    'http://127.0.0.1:8080',
    'https://frasay.github.io'
  ]
)
on conflict (public_key) do nothing;
