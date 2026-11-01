-- ============================================================================
-- LightWatch242 — 0018_growth_metrics
-- Who is reporting, how they found us, and how fast outages get verified.
--
-- 1. Report attribution. Two nullable columns on reports record how the
--    reporter arrived (src/lib/attribution.ts): a coarse channel and a short
--    source label — "search"/"google", "whatsapp"/"bot", "push"/"push".
--    Nullable on purpose: every report filed before this migration, and any
--    client that doesn't send it, is simply "unknown". Nothing is backfilled
--    because nothing can be known after the fact.
--
-- 2. growth_metrics(p_days) — admin analytics over the same calendar-aligned
--    window as history_stats (0009), computed on read in one round trip:
--      uniqueReporters        distinct reporters (session_id) in the period
--      newReporters           …whose first-ever report falls in the period
--      repeatReporters        …who have reported two or more separate
--                             outages over the whole record. "Separate" =
--                             distinct outage events; reports that never
--                             joined an event count by Nassau calendar day.
--      verifiedMeasured       verified events in the period with a
--                             measurable verification time
--      medianMinutesToVerify  first report → the report that brought the
--                             3rd distinct reporter
--      byChannel              reports per acquisition channel ('unknown' for
--                             NULL), descending
--
-- Time to verify needs no new timestamp: verification happens at the moment
-- the 3rd distinct reporter's first report on the event lands, and reports
-- are never hard-deleted, so it can be read straight off the record —
-- including for every outage before this migration. Restoration signals
-- ("[Power restored]" — RESTORED_PREFIX in src/lib/constants.ts) attach to
-- events without counting as reporters (0011), so they are excluded here too.
-- Appliance-damage reports also attach to events (as corroboration) without
-- counting toward verification, so they are left out of the timing — though
-- their senders still count as reporters in the growth numbers.
-- Keep the 3 in sync with VERIFY_THRESHOLD in src/lib/constants.ts and the
-- definitions in sync with DemoProvider.getAdminAnalytics.
--
-- Safe to apply ahead of the code that uses it: the columns are nullable and
-- unread by older code. The app also tolerates the columns being absent
-- (createReport retries without them), so apply order is not critical — but
-- apply this before deploying to start recording attribution immediately.
-- ============================================================================

alter table reports
  add column if not exists acq_channel text,
  add column if not exists acq_detail  text;

alter table reports drop constraint if exists reports_acq_channel_chk;
alter table reports add constraint reports_acq_channel_chk
  check (acq_channel is null
         or acq_channel in ('search','social','whatsapp','push','referral','direct'));

alter table reports drop constraint if exists reports_acq_detail_chk;
alter table reports add constraint reports_acq_detail_chk
  check (acq_detail is null or char_length(acq_detail) <= 64);

create or replace function growth_metrics(p_days int)
returns jsonb
language sql
stable
set search_path = public
as $$
with bounds as (
  select (date_trunc('day', now()) - make_interval(days => p_days - 1)) as since
),
all_r as (
  select * from reports
  where is_hidden = false
    and session_id is not null
    and coalesce(description, '') not like '[Power restored]%'
),
r as (
  select * from all_r where created_at >= (select since from bounds)
),
period_reporters as (
  select distinct session_id from r
),
firsts as (
  select session_id, min(created_at) as first_at
  from all_r
  where session_id in (select session_id from period_reporters)
  group by session_id
),
outages_per_reporter as (
  select session_id,
         count(distinct coalesce(
           outage_event_id::text,
           'day:' || ((created_at at time zone 'America/Nassau')::date)::text
         )) as n
  from all_r
  where session_id in (select session_id from period_reporters)
  group by session_id
),
ver as (
  select id, first_reported_at from outage_events
  where first_reported_at is not null
    and first_reported_at >= (select since from bounds)
    -- Keep in sync with VERIFY_THRESHOLD in src/lib/constants.ts
    and unique_reporter_count >= 3
),
reporter_firsts as (
  select v.id, v.first_reported_at, x.session_id, min(x.created_at) as t
  from ver v
  join all_r x on x.outage_event_id = v.id
  -- Corroborating damage reports attach to the event but never count toward
  -- verification (recompute_outage_event, 0015) — so they can't verify it.
             and x.issue_family <> 'appliance_damage'
  group by v.id, v.first_reported_at, x.session_id
),
third as (
  select id, first_reported_at, t,
         row_number() over (partition by id order by t) as rn
  from reporter_firsts
),
verify_times as (
  select extract(epoch from (t - first_reported_at)) / 60.0 as mins
  from third
  where rn = 3 and t >= first_reported_at
),
channels as (
  select coalesce(acq_channel, 'unknown') as channel, count(*) as n
  from reports
  where is_hidden = false
    and created_at >= (select since from bounds)
  group by 1
)
select jsonb_build_object(
  'periodDays', p_days,
  'uniqueReporters', (select count(*) from period_reporters),
  'newReporters', (select count(*) from firsts
                   where first_at >= (select since from bounds)),
  'repeatReporters', (select count(*) from outages_per_reporter where n >= 2),
  'verifiedMeasured', (select count(*) from verify_times),
  'medianMinutesToVerify', (select percentile_cont(0.5) within group (order by mins)
                            from verify_times),
  'byChannel', coalesce(
    (select jsonb_agg(jsonb_build_object('channel', channel, 'count', n)
                      order by n desc, channel)
     from channels),
    '[]'::jsonb)
)
$$;

-- Admin-only: the server calls it with the service role. Postgres grants
-- EXECUTE to PUBLIC by default, so revoking from anon/authenticated alone
-- (the 0011 pattern) still leaves them a path in through PUBLIC. Revoke that
-- too and grant the service role explicitly. (Through RLS a client would
-- read nothing from raw reports anyway; this keeps it uncallable as well.)
revoke execute on function growth_metrics(int) from public, anon, authenticated;
grant execute on function growth_metrics(int) to service_role;
