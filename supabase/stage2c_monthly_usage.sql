-- ============================================================================
-- FormGate — Stage 2C: Monthly Submission Counters & 80% / 100% Warnings
-- ============================================================================
-- HOW TO RUN THIS FILE:
-- 1. Open your Supabase Dashboard -> SQL Editor (left sidebar).
-- 2. Paste this entire script and click "Run".
--
-- What this does:
-- - Creates the `site_monthly_usage` table to track monthly counts and record
--   when 80% and 100% warning emails have already been sent (so you never get
--   duplicate alerts in the same month).
-- - Adds an atomic `increment_site_monthly_usage` database function for the Worker.
-- - Backfills existing submissions from the current month into the counter.
-- - Configures Row Level Security so your Admin Dashboard can display usage bars.
-- ============================================================================

-- 1. MONTHLY USAGE TABLE
create table if not exists public.site_monthly_usage (
  site_id uuid not null references public.sites(id) on delete cascade,
  month_key text not null, -- Format: 'YYYY-MM' (UTC), e.g., '2026-11'
  submission_count integer not null default 0 check (submission_count >= 0),
  warned_80_at timestamptz,
  warned_100_at timestamptz,
  updated_at timestamptz not null default now(),
  primary key (site_id, month_key)
);

-- 2. ROW LEVEL SECURITY & PERMISSIONS
alter table public.site_monthly_usage enable row level security;

grant select, insert, update, delete on public.site_monthly_usage to service_role;
grant select on public.site_monthly_usage to authenticated;

drop policy if exists "Users can view monthly usage for their own sites" on public.site_monthly_usage;
create policy "Users can view monthly usage for their own sites"
  on public.site_monthly_usage
  for select
  to authenticated
  using (
    exists (
      select 1
      from public.sites
      where sites.id = site_monthly_usage.site_id
        and sites.owner_id = auth.uid()
    )
  );

-- 3. ATOMIC COUNTER INCREMENT FUNCTION (called by your Cloudflare Worker)
create or replace function public.increment_site_monthly_usage(
  p_site_id uuid,
  p_month_key text
)
returns table (
  submission_count integer,
  warned_80_at timestamptz,
  warned_100_at timestamptz
)
language plpgsql
security definer
set search_path = public
as $$
begin
  return query
  insert into public.site_monthly_usage (site_id, month_key, submission_count, updated_at)
  values (p_site_id, p_month_key, 1, now())
  on conflict (site_id, month_key)
  do update set
    submission_count = site_monthly_usage.submission_count + 1,
    updated_at = now()
  returning
    site_monthly_usage.submission_count,
    site_monthly_usage.warned_80_at,
    site_monthly_usage.warned_100_at;
end;
$$;

revoke all on function public.increment_site_monthly_usage(uuid, text) from public;
grant execute on function public.increment_site_monthly_usage(uuid, text) to service_role;

-- 4. BACKFILL EXISTING SUBMISSIONS INTO MONTHLY COUNTERS
insert into public.site_monthly_usage (site_id, month_key, submission_count, updated_at)
select
  site_id,
  to_char(created_at at time zone 'UTC', 'YYYY-MM') as month_key,
  count(*)::integer as submission_count,
  now()
from public.submissions
group by site_id, to_char(created_at at time zone 'UTC', 'YYYY-MM')
on conflict (site_id, month_key)
do update set
  submission_count = greatest(site_monthly_usage.submission_count, excluded.submission_count),
  updated_at = now();
