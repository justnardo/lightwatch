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
-- Returns one jsonb value rather than a set of rows, following history_stats
-- (0009) and reported_areas (0016). A set-returning function is subject to
-- PostgREST's max-rows setting — a server-side cap this app does not control
-- and cannot detect — which would silently truncate the rollup and reinstate
-- the very bug this migration removes, one layer further out. Area names are
-- free text (validate.ts accepts any settlement up to 80 characters), so the
-- group count has no hard ceiling to fall back on. One row cannot be cut
-- short by a row limit.
--
-- Security invoker with a pinned search_path, per the 0011 convention. The
-- server calls this as the service role; an anon caller reaches it under RLS
-- and 0002 grants no public select on raw `reports`, so it returns nothing.
-- ============================================================================

create or replace function area_report_stats()
returns jsonb
language sql
stable
set search_path = public
as $$
  select coalesce(jsonb_agg(
    jsonb_build_object(
      'island', a.island,
      'area', a.area,
      'totalReports', a.total_reports,
      'activeReports', a.active_reports,
      'resolvedReports', a.resolved_reports,
      'applianceDamageReports', a.appliance_damage_reports,
      'lastReportedAt', a.last_reported_at
    )
    -- Busiest first: /dashboard takes the top 8 straight off this order.
    -- Island and area both break ties, because area names are unique only
    -- WITHIN an island (Bimini and Exuma both have a Williams Town — see
    -- ISLAND_AREAS in src/lib/constants.ts). Without the island, two
    -- equal-volume rows sharing a name could still swap places between
    -- requests, including across the dashboard's eighth-row boundary.
    order by a.total_reports desc, a.island, a.area
  ), '[]'::jsonb)
  from (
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
  ) a
$$;
