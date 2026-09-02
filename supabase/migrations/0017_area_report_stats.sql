-- ============================================================================
-- LightWatch242 — 0017_area_report_stats
-- Per-area report rollups over the complete record.
--
-- Companion to 0016. That one fixed the sitemap's existence check; this one
-- fixes the counts, which have the same root cause: getAreaStats() read raw
-- `reports` with .limit(2000), no ordering and no server-side grouping, then
-- aggregated in Node. Reports are never hard-deleted — expiry only changes
-- status — so past 2000 rows the sample is arbitrary and every number built
-- from it is wrong, silently, and more wrong the busier the site gets.
--
-- It is not only the totals that suffer. /dashboard shows the eight busiest
-- areas and /outage orders each island's directory by volume, so ranking an
-- arbitrary sample can put the wrong areas on the list altogether.
--
-- Compute-on-read rather than a maintained rollup table, following
-- history_stats (0009): the result is bounded by geography — one row per
-- populated area, a few hundred at most — so there is no trigger, backfill or
-- cron reconciliation to drift out of step with the reports it summarises.
-- (The area_stats table from 0001 is the never-built Phase 2 of that other
-- design; nothing writes to it, and this deliberately does not revive it.)
--
-- The definitions are unchanged — this migration makes the existing numbers
-- complete, it does not redefine them. Kept in step with the JS aggregation
-- that used to compute them and with DemoProvider.getAreaStats in
-- src/lib/server/data/demo.ts:
--   totalReports    every non-hidden report, expired ones included (they
--                   leave the live map but never the record)
--   activeReports   status 'reported' or the legacy 'multiple_reports'
--   resolvedReports status 'resolved' (includes "[Power restored]" signals)
--   lastReportedAt  max(created_at)
--
-- Security invoker with a pinned search_path, per the 0011 convention. The
-- server calls this as the service role; an anon caller reaches it under RLS
-- and 0002 grants no public select on raw `reports`, so it returns nothing.
-- ============================================================================

create or replace function area_report_stats()
returns table (
  island                   text,
  area                     text,
  total_reports            bigint,
  active_reports           bigint,
  resolved_reports         bigint,
  appliance_damage_reports bigint,
  last_reported_at         timestamptz
)
language sql
stable
set search_path = public
as $$
  select
    r.island,
    r.area,
    count(*) as total_reports,
    count(*) filter (where r.status in ('reported', 'multiple_reports')) as active_reports,
    count(*) filter (where r.status = 'resolved') as resolved_reports,
    count(*) filter (where r.issue_type = 'appliance_damage') as appliance_damage_reports,
    max(r.created_at) as last_reported_at
  from reports r
  where r.is_hidden = false
  group by r.island, r.area
  -- Busiest first: /dashboard takes the top 8 straight off this order. Area
  -- name breaks ties so equal-volume areas do not shuffle between requests.
  order by total_reports desc, r.area
$$;
