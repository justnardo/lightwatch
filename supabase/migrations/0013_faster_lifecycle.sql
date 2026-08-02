-- ============================================================================
-- LightWatch242 — 0013_faster_lifecycle
-- Shorten the public lifecycle to match how fast BPL actually restores power.
--
-- Launch feedback: restorations usually land within 1–3 hours, but clusters
-- kept showing as live outages for 6 quiet hours and stayed on the map for
-- 12 — reporters watched their own long-restored outage all evening. New
-- pacing, derived from CLUSTER_WINDOW_HOURS (3h), mirrored in
-- src/lib/constants.ts and src/lib/server/clustering.ts:
--
--   quiet 1× window (3h)  → possibly_restored   (was 6h)
--   quiet 2× window (6h)  → expired             (was 12h)
--   report TTL             = 6h                 (was 12h)
--   resolved markers visible 3h after resolution (was 6h)
--
-- Everything expired remains in the historical record; only map visibility
-- shortens. Same body as 0008 otherwise (expire before demote, moderator
-- holds suspend every transition).
-- ============================================================================

create or replace function expire_stale_reports()
returns void
language plpgsql
set search_path = public
as $$
begin
  update reports
  set status = 'expired'
  where status in ('reported','multiple_reports')
    and expires_at is not null
    and expires_at < now()
    and is_hidden = false;

  -- Expire before demote (see 0007). Skip clusters under a moderator hold.
  update outage_events
  set status = 'expired'
  where status in ('active','monitoring','possibly_restored')
    and (held_until is null or held_until < now())
    and coalesce(last_reported_at, created_at) < (now() - interval '6 hours');

  update outage_events
  set status = 'possibly_restored'
  where status in ('active','monitoring')
    and (held_until is null or held_until < now())
    and coalesce(last_reported_at, created_at) < (now() - interval '3 hours');

  update reports
  set status = 'expired'
  where status in ('resolved','possibly_restored')
    and updated_at < (now() - interval '3 hours');

  update outage_events
  set status = 'expired'
  where status = 'resolved'
    and (held_until is null or held_until < now())
    and coalesce(resolved_at, updated_at) < (now() - interval '3 hours');
end;
$$;

-- Reports already on the map were stamped with the old 12h TTL at insert.
-- Cap them at the new 6h so the map catches up on the next expiry run
-- instead of a day later. least() keeps any TTL that was already shorter.
update reports
set expires_at = least(expires_at, created_at + interval '6 hours')
where status in ('reported','multiple_reports')
  and expires_at is not null;
