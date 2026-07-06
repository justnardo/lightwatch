-- ============================================================================
-- LightWatch.bs — 0002_rls
-- Row Level Security, public-facing views, and realtime configuration.
--
-- SECURITY MODEL (decided here, on purpose):
--
--   1. ALL WRITES go through server-side routes using the Supabase SERVICE
--      ROLE key. service_role has BYPASSRLS, so no client-facing INSERT/
--      UPDATE/DELETE policies exist. This is what lets us validate, de-dup,
--      and rate-limit every write in one place, and what keeps the WhatsApp
--      agent scoped to insert-only at the route layer.
--
--   2. CLIENTS (anon / authenticated) get READ access only, and only through
--      controlled surfaces:
--        - public_reports  : rounded coordinates, no PII, non-hidden only
--        - public_evidence : is_public evidence for non-hidden reports only
--        - outage_events   : aggregate clusters (safe to read directly)
--        - area_stats      : aggregate rollups (safe to read directly)
--      The raw `reports` table, `appliance_damage_claims`, and
--      `whatsapp_sessions` are NEVER directly client-readable.
--
--   3. PRIVACY: exact lat/lng live in `reports` but are never exposed to
--      clients. The public view rounds to 3 decimals (~110 m) so the map is
--      useful at neighbourhood level without pinning anyone's house.
--
--   4. REALTIME/PRIVACY TENSION (important): Supabase Realtime respects RLS
--      and works on TABLES, not views. To avoid streaming exact coordinates,
--      the public map's live layer is `outage_events` (verified clusters —
--      exactly what should pulse live), NOT raw reports. Individual reports
--      load via the rounded `public_reports` view on fetch/refresh. If live
--      raw pins are ever required, the upgrade path is a rounded mirror table
--      fed by trigger (documented at the bottom of this file).
-- ============================================================================


-- ----------------------------------------------------------------------------
-- Admin helper: is the current auth user an admin/moderator?
-- ----------------------------------------------------------------------------
create or replace function is_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from admin_users a where a.user_id = auth.uid()
  );
$$;


-- ----------------------------------------------------------------------------
-- Enable RLS everywhere. Once enabled with no permissive policy, access is
-- DENIED by default regardless of role grants (service_role bypasses RLS).
-- RLS is NOT forced, so the definer-owned public views below can still read
-- their base tables.
-- ----------------------------------------------------------------------------
alter table reports                  enable row level security;
alter table outage_events            enable row level security;
alter table report_evidence          enable row level security;
alter table appliance_damage_claims  enable row level security;
alter table area_stats               enable row level security;
alter table whatsapp_sessions        enable row level security;
alter table admin_users              enable row level security;


-- ----------------------------------------------------------------------------
-- reports: no client read of the raw table. Admins may read everything.
-- (Public read happens through public_reports below.)
-- ----------------------------------------------------------------------------
create policy reports_admin_read on reports
  for select to authenticated
  using (is_admin());


-- ----------------------------------------------------------------------------
-- outage_events: clusters are public aggregates — direct read allowed.
-- ----------------------------------------------------------------------------
create policy outage_events_public_read on outage_events
  for select to anon, authenticated
  using (true);


-- ----------------------------------------------------------------------------
-- report_evidence: no direct client read (served via public_evidence view).
-- Admins may read everything.
-- ----------------------------------------------------------------------------
create policy report_evidence_admin_read on report_evidence
  for select to authenticated
  using (is_admin());


-- ----------------------------------------------------------------------------
-- appliance_damage_claims: PII-bearing. Admin read only. No public surface.
-- ----------------------------------------------------------------------------
create policy claims_admin_read on appliance_damage_claims
  for select to authenticated
  using (is_admin());


-- ----------------------------------------------------------------------------
-- area_stats: aggregate rollups — direct read allowed.
-- ----------------------------------------------------------------------------
create policy area_stats_public_read on area_stats
  for select to anon, authenticated
  using (true);


-- ----------------------------------------------------------------------------
-- whatsapp_sessions: intentionally NO policies. Service role only.
-- ----------------------------------------------------------------------------
-- (no policies)


-- ----------------------------------------------------------------------------
-- admin_users: a user may read their own row; admins may read all.
-- ----------------------------------------------------------------------------
create policy admin_users_self_read on admin_users
  for select to authenticated
  using (user_id = auth.uid() or is_admin());


-- ============================================================================
-- PUBLIC VIEWS (the only report/evidence surfaces clients may read)
-- Owner-privilege views: they read the base tables on the caller's behalf and
-- expose a safe, rounded, non-PII subset. Access is granted below.
-- ============================================================================

-- Rounded, de-identified reports for the public map.
create view public_reports as
select
  r.id,
  r.issue_type,
  r.issue_family,
  r.outage_event_id,
  r.island,
  r.area,
  round(r.latitude,  3) as latitude,     -- ~110 m blur; exact value stays private
  round(r.longitude, 3) as longitude,
  r.status,
  r.created_at,
  r.expires_at
from reports r
where r.is_hidden = false;

-- Public evidence: only items explicitly marked public, on non-hidden reports.
create view public_evidence as
select
  e.id,
  e.report_id,
  e.file_url,
  e.file_type,
  e.evidence_type,
  e.uploaded_at
from report_evidence e
join reports r on r.id = e.report_id
where e.is_public = true
  and r.is_hidden = false;

grant select on public_reports  to anon, authenticated;
grant select on public_evidence to anon, authenticated;


-- ============================================================================
-- REALTIME
-- Add only the safe, aggregate tables to the realtime publication. The public
-- map subscribes to cluster changes; raw reports are never streamed.
-- ============================================================================
alter publication supabase_realtime add table outage_events;
alter publication supabase_realtime add table area_stats;


-- ----------------------------------------------------------------------------
-- OPTIONAL — allow constrained direct anonymous inserts to `reports`
-- (only if you decide NOT to funnel every write through a server route).
-- Left commented; the recommended model is server-route + service role.
--
--   create policy reports_anon_insert on reports
--     for insert to anon
--     with check (
--       source = 'web'
--       and issue_type in ('power_outage','flickering_power','low_voltage',
--                          'broken_streetlight','grid_issue','appliance_damage')
--       and is_hidden = false
--       and is_flagged = false
--     );
--   -- NOTE: RLS cannot rate-limit. If you enable this, enforce per-session
--   -- and per-IP limits at the edge, or spammers can flood inserts freely.
-- ----------------------------------------------------------------------------


-- ----------------------------------------------------------------------------
-- OPTIONAL — live raw pins upgrade path (if realtime on rounded individual
-- reports is later required):
--   1. create table public_reports_live (mirror of the view columns);
--   2. trigger on reports AFTER INSERT/UPDATE to upsert a rounded row;
--   3. alter publication supabase_realtime add table public_reports_live;
--   4. add an anon SELECT policy using (true) on the mirror.
-- This streams live pins without ever exposing exact coordinates.
-- ----------------------------------------------------------------------------
