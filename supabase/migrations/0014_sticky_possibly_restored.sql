-- ============================================================================
-- LightWatch242 — 0014_sticky_possibly_restored
-- Stop the recompute cron from undoing the possibly_restored demotion.
--
-- recompute_outage_event() rebuilt an event's status as active/monitoring
-- unless it was resolved/expired — it didn't know possibly_restored exists.
-- recompute_recent_events() (cron, every minute) covers clusters with
-- activity in the last 6 hours, and under 0013's pacing a cluster demotes at
-- 3 quiet hours: squarely inside that window. So expiry demoted a quiet
-- cluster and the next recompute tick promoted it straight back, and the map
-- showed a live outage again. (Under the old 6h demotion the two windows
-- met exactly, which is why this never surfaced before.)
--
-- Rule: a possibly_restored cluster stays possibly_restored while it remains
-- quiet (newest member evidence older than the 3h demotion threshold). Fresh
-- evidence reactivates it — both here and in link_report_to_cluster(), which
-- already flips the status explicitly when a new report attaches.
-- Mirrored in src/lib/server/clustering.ts.
-- ============================================================================

create or replace function recompute_outage_event(p_event_id uuid)
returns void
language plpgsql
set search_path = public
as $$
declare
  v_reports        integer;
  v_unique         integer;
  v_first          timestamptz;
  v_last           timestamptz;
  v_dominant       text;
  v_verify_thresh  integer := 3;
begin
  select
    count(*),
    count(distinct coalesce(reporter_id::text, session_id, id::text)),
    min(created_at),
    max(created_at)
  into v_reports, v_unique, v_first, v_last
  from reports
  where outage_event_id = p_event_id
    and is_hidden = false
    and issue_family <> 'appliance_damage'
    and status <> 'resolved';

  select issue_type
  into v_dominant
  from reports
  where outage_event_id = p_event_id
    and is_hidden = false
    and issue_family <> 'appliance_damage'
    and status <> 'resolved'
  group by issue_type
  order by count(*) desc
  limit 1;

  update outage_events e
  set report_count          = coalesce(v_reports, 0),
      unique_reporter_count = coalesce(v_unique, 0),
      first_reported_at     = v_first,
      last_reported_at      = v_last,
      dominant_issue_type   = v_dominant,
      -- promote to 'active' (verified) once the unique-reporter bar is met;
      -- leave resolved/expired untouched, and keep a quiet possibly_restored
      -- demoted — only evidence fresher than the demotion threshold revives it.
      status = case
                 when e.status in ('resolved','expired') then e.status
                 when e.status = 'possibly_restored'
                      and (v_last is null or v_last < (now() - interval '3 hours'))
                   then 'possibly_restored'
                 when coalesce(v_unique,0) >= v_verify_thresh then 'active'
                 else 'monitoring'
               end
  where e.id = p_event_id;

  -- Reflect verification back onto the member reports for display.
  if coalesce(v_unique,0) >= v_verify_thresh then
    update reports
    set status = 'multiple_reports'
    where outage_event_id = p_event_id
      and status = 'reported'
      and is_hidden = false;
  end if;
end;
$$;
