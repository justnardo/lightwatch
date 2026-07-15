-- ============================================================================
-- LightWatch242 — 0009_history_stats
-- Aggregated outage history for the public /history page, in one round trip.
--
-- Reports and events are never hard-deleted (expiry only changes status), so
-- the archive already exists; this reads it. The JSON shape AND the
-- calendar-aligned window mirror the HistoryStats interface in
-- src/lib/types.ts and the demo implementation in
-- src/lib/server/data/demo.ts — keep the three in sync.
--
-- "Verified" = unique_reporter_count >= 3, the clustering engine's own
-- threshold (VERIFY_THRESHOLD in src/lib/constants.ts).
-- ============================================================================

create or replace function history_stats(p_days int)
returns jsonb
language sql
stable
as $$
with bounds as (
  -- Calendar-aligned window: today plus the previous N-1 full days. The same
  -- bound feeds the report filter AND the generated day series, so every
  -- report in the period has a daily bucket and the chart sums to the KPIs.
  select (date_trunc('day', now()) - make_interval(days => p_days - 1)) as since,
         (date_trunc('day', now()) - make_interval(days => p_days - 1))::date as start_day
),
r as (
  select * from reports
  where is_hidden = false
    and created_at >= (select since from bounds)
),
days as (
  select generate_series(
    (select start_day from bounds),
    date_trunc('day', now())::date,
    interval '1 day'
  )::date as d
),
counts as (
  select created_at::date as d,
    count(*) filter (where issue_family = 'power_loss') as pl,
    count(*) filter (where issue_family = 'streetlight') as sl,
    count(*) filter (where issue_family = 'appliance_damage') as ad
  from r
  group by 1
),
daily as (
  select jsonb_agg(
    jsonb_build_object(
      'date', to_char(days.d, 'YYYY-MM-DD'),
      'powerLoss', coalesce(counts.pl, 0),
      'streetlight', coalesce(counts.sl, 0),
      'applianceDamage', coalesce(counts.ad, 0)
    ) order by days.d
  ) as v
  from days
  left join counts on counts.d = days.d
),
ver as (
  select * from outage_events
  where first_reported_at is not null
    and first_reported_at >= (select since from bounds)
    -- Keep in sync with VERIFY_THRESHOLD in src/lib/constants.ts
    and unique_reporter_count >= 3
),
med as (
  select percentile_cont(0.5) within group (order by dur) as m
  from (
    select extract(epoch from (
      case
        when status = 'resolved' and resolved_at is not null then resolved_at
        when status = 'expired' and last_reported_at is not null then last_reported_at
        else null
      end - first_reported_at
    )) / 3600.0 as dur
    from ver
  ) t
  where dur is not null and dur > 0
),
areas as (
  select island, area, count(*) as reports, max(created_at) as last_at
  from r
  group by island, area
),
area_ver as (
  select island, area, count(*) as v from ver group by island, area
),
top_areas as (
  select jsonb_agg(
    jsonb_build_object(
      'island', a.island,
      'area', a.area,
      'reports', a.reports,
      'verifiedEvents', coalesce(av.v, 0),
      'lastReportAt', a.last_at
    ) order by a.reports desc
  ) as v
  from (select * from areas order by reports desc, area limit 10) a
  left join area_ver av on av.island = a.island and av.area = a.area
)
select jsonb_build_object(
  'periodDays', p_days,
  'totalReports', (select count(*) from r),
  'verifiedEvents', (select count(*) from ver),
  'areasAffected', (select count(*) from areas),
  'medianOutageHours', (select m from med),
  'daily', coalesce((select v from daily), '[]'::jsonb),
  'topAreas', coalesce((select v from top_areas), '[]'::jsonb)
)
$$;
