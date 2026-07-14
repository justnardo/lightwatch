-- ============================================================================
-- LightWatch242 — 0007_fix_event_expiry
-- Fix: outage events could never leave 'possibly_restored'.
--
-- The 0003 version of expire_stale_reports() demoted active/monitoring events
-- to possibly_restored after 6h of quiet, and expired only 'resolved' events.
-- There was no possibly_restored → expired path, so a cluster that went quiet
-- (e.g. a long outage where everyone already reported) stayed on the map
-- forever. The TypeScript engine (src/lib/server/clustering.ts) already
-- expires any open event quiet for 4× the cluster window (12h); this brings
-- the SQL back in line.
--
-- Thresholds mirror clustering.ts — keep them in sync:
--   QUIET_MS  = 2 × CLUSTER_WINDOW_HOURS(3h) =  6h  → possibly_restored
--   EXPIRE_MS = 4 × CLUSTER_WINDOW_HOURS(3h) = 12h  → expired
-- ============================================================================

create or replace function expire_stale_reports()
returns void
language plpgsql
as $$
begin
  update reports
  set status = 'expired'
  where status in ('reported','multiple_reports')
    and expires_at is not null
    and expires_at < now()
    and is_hidden = false;

  -- Any open cluster (including possibly_restored) with no fresh reports for
  -- 12h is treated as over and leaves the map. THIS is the transition 0003
  -- was missing. Run before the 6h demote so a >12h-quiet event expires in a
  -- single write instead of being demoted then expired in the same pass.
  update outage_events
  set status = 'expired'
  where status in ('active','monitoring','possibly_restored')
    and coalesce(last_reported_at, created_at) < (now() - interval '12 hours');

  -- A cluster with nothing fresh for 6h (but under 12h) drops to
  -- possibly_restored.
  update outage_events
  set status = 'possibly_restored'
  where status in ('active','monitoring')
    and coalesce(last_reported_at, created_at) < (now() - interval '6 hours');

  -- Resolved/restored markers stay visible for 6h, then leave the map.
  update reports
  set status = 'expired'
  where status in ('resolved','possibly_restored')
    and updated_at < (now() - interval '6 hours');

  update outage_events
  set status = 'expired'
  where status = 'resolved'
    and coalesce(resolved_at, updated_at) < (now() - interval '6 hours');
end;
$$;

-- One-time backfill: clear the events that were stranded in possibly_restored
-- under the old function (runs the corrected logic immediately).
select expire_stale_reports();
