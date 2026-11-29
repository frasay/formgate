-- ============================================================================
-- FormGate — Stage 2A: Admin Dashboard Ownership & Row Level Security (RLS)
-- ============================================================================
-- HOW TO RUN THIS FILE:
-- 1. Open your Supabase Dashboard -> SQL Editor (left sidebar).
-- 2. Paste this entire script and click "Run".
--
-- What this does:
-- - Assigns your existing `demo-site` website to your Admin user account.
-- - Grants logged-in (`authenticated`) users SQL permissions on `sites` and
--   `submissions`, while Row Level Security ensures each user can ONLY see
--   and edit websites & submissions that belong to their own `owner_id`.
-- - Unauthenticated (`anon`) public visitors still have ZERO access.
-- ============================================================================

-- 1. Assign ownership of your starter `demo-site` to your Admin user UID
update public.sites
set owner_id = '15dab1e4-6726-43fd-9cc6-f7f053f16ad6'
where public_key = 'demo-site'
  and owner_id is null;

-- 2. Grant SQL-level table permissions to logged-in (`authenticated`) users
--    (Actual row access is strictly controlled by the RLS policies below!)
grant usage on schema public to authenticated;
grant select, insert, update, delete on public.sites to authenticated;
grant select, update, delete on public.submissions to authenticated;

-- 3. Row Level Security policies for `sites`
drop policy if exists "Users can view their own sites" on public.sites;
create policy "Users can view their own sites"
  on public.sites
  for select
  to authenticated
  using (owner_id = auth.uid());

drop policy if exists "Users can create their own sites" on public.sites;
create policy "Users can create their own sites"
  on public.sites
  for insert
  to authenticated
  with check (owner_id = auth.uid());

drop policy if exists "Users can update their own sites" on public.sites;
create policy "Users can update their own sites"
  on public.sites
  for update
  to authenticated
  using (owner_id = auth.uid())
  with check (owner_id = auth.uid());

drop policy if exists "Users can delete their own sites" on public.sites;
create policy "Users can delete their own sites"
  on public.sites
  for delete
  to authenticated
  using (owner_id = auth.uid());

-- 4. Row Level Security policies for `submissions`
--    A logged-in user can ONLY view, update status, or delete submissions
--    that belong to one of their own websites.
drop policy if exists "Users can view submissions for their own sites" on public.submissions;
create policy "Users can view submissions for their own sites"
  on public.submissions
  for select
  to authenticated
  using (
    exists (
      select 1
      from public.sites
      where sites.id = submissions.site_id
        and sites.owner_id = auth.uid()
    )
  );

drop policy if exists "Users can update submissions for their own sites" on public.submissions;
create policy "Users can update submissions for their own sites"
  on public.submissions
  for update
  to authenticated
  using (
    exists (
      select 1
      from public.sites
      where sites.id = submissions.site_id
        and sites.owner_id = auth.uid()
    )
  )
  with check (
    exists (
      select 1
      from public.sites
      where sites.id = submissions.site_id
        and sites.owner_id = auth.uid()
    )
  );

drop policy if exists "Users can delete submissions for their own sites" on public.submissions;
create policy "Users can delete submissions for their own sites"
  on public.submissions
  for delete
  to authenticated
  using (
    exists (
      select 1
      from public.sites
      where sites.id = submissions.site_id
        and sites.owner_id = auth.uid()
    )
  );
