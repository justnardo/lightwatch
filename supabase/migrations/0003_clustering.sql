-- ============================================================================
-- LightWatch242 — 0003_clustering
-- Cluster formation, damage-to-event corroboration, and stale expiry.
--
-- These are the "background functions" from the architecture. They are meant
-- to be called from a server route right after a report is written, or on a
-- schedule (pg_cron). All thresholds are intentionally simple and tunable;
-- the MVP clusters by (island, area, issue_family) within a rolling time
-- window. Geographic-radius refinement is the PostGIS upgrade noted in 0001.
--
-- TUNABLES (change here):
--   cluster window .............. 3 hours
--   verification threshold ...... 3 unique reporters
--   damage corroboration window . outage active within 12h of the incident
-- ============================================================================


-- ----------------------------------------------------------------------------
-- Recompute an event's rollups from its (non-hidden) member reports, and set
-- verification status once enough DISTINCT reporters have contributed.
-- ----------------------------------------------------------------------------
create or replace function recompute_outage_event(p_event_id uuid)
returns void
language plpgsql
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
    and is_hidden = false;

  select issue_type
  into v_dominant
  from reports
  where outage_event_id = p_event_id and is_hidden = false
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
      -- leave resolved/expired states untouched.
      status = case
                 when e.status in ('resolved','expired') then e.status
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


-- ----------------------------------------------------------------------------
-- Indexes that keep cluster attachment O(1) at scale. The "is this reporter
-- already in this cluster?" existence check below probes one of these directly
-- instead of scanning every member row — which is what stops a mass event
-- (nationwide blackout) from turning each insert into an O(n) scan of an
-- ever-growing cluster.
-- ----------------------------------------------------------------------------
create index if not exists idx_reports_event_session
  on reports (outage_event_id, session_id) where is_hidden = false;
create index if not exists idx_reports_event_reporter
  on reports (outage_event_id, reporter_id) where is_hidden = false;
-- Makes the deferred member-status flip in recompute cheap to locate.
create index if not exists idx_reports_event_status
  on reports (outage_event_id, status) where is_hidden = false;


-- ----------------------------------------------------------------------------
-- Attach a freshly-inserted report to a cluster (creating one if needed).
-- Streetlight and power_loss families cluster independently. Appliance-damage
-- reports are routed to corroboration instead (see link_damage_to_event).
-- Call this once, right after inserting the report.
--
-- SCALE NOTE: this used to call recompute_outage_event() on every insert, which
-- re-scans the whole cluster each time — O(n) per write, O(n^2) for a hot
-- cluster during a mass event. It now does an O(1) INCREMENTAL bump instead:
-- a single indexed existence check ("is this reporter new to the cluster?")
-- plus one single-row UPDATE. The authoritative full recompute (exact distinct
-- count, dominant type, member-status flip) is reconciled seconds later by
-- recompute_recent_events() on a pg_cron schedule, so any drift self-heals.
-- ----------------------------------------------------------------------------
create or replace function link_report_to_cluster(p_report_id uuid)
returns uuid
language plpgsql
as $$
declare
  r               reports%rowtype;
  v_event_id      uuid;
  v_window        interval := interval '3 hours';
  v_is_new        boolean;
  v_verify_thresh integer := 3;
begin
  select * into r from reports where id = p_report_id;
  if not found then
    return null;
  end if;

  -- Damage reports don't form outage clusters; they get corroborated.
  if r.issue_family = 'appliance_damage' then
    return link_damage_to_event(p_report_id);
  end if;

  -- Find an open cluster in the same area + family, recently active.
  select id into v_event_id
  from outage_events
  where island = r.island
    and area = r.area
    and issue_family = r.issue_family
    and status in ('active','monitoring','possibly_restored')
    and coalesce(last_reported_at, created_at) >= (now() - v_window)
  order by coalesce(last_reported_at, created_at) desc
  limit 1;

  -- None open -> start a new cluster.
  if v_event_id is null then
    insert into outage_events (island, area, issue_family,
                               center_latitude, center_longitude, status)
    values (r.island, r.area, r.issue_family,
            r.latitude, r.longitude, 'monitoring')
    returning id into v_event_id;
  end if;

  update reports set outage_event_id = v_event_id where id = p_report_id;

  -- Is this a reporter the cluster hasn't seen? Indexed probe, not a full scan.
  -- Mirrors recompute's identity rule: reporter_id first, else session_id, else
  -- the report itself (an identity-less report is always distinct).
  if r.reporter_id is not null then
    v_is_new := not exists (
      select 1 from reports
      where outage_event_id = v_event_id and reporter_id = r.reporter_id
        and id <> p_report_id and is_hidden = false
    );
  elsif r.session_id is not null then
    v_is_new := not exists (
      select 1 from reports
      where outage_event_id = v_event_id and session_id = r.session_id
        and id <> p_report_id and is_hidden = false
    );
  else
    v_is_new := true;
  end if;

  -- Single-row incremental update. Promotion to 'active' happens the moment the
  -- distinct-reporter bar is crossed, so verification is still real-time.
  update outage_events e
  set report_count          = report_count + 1,
      unique_reporter_count = unique_reporter_count + (case when v_is_new then 1 else 0 end),
      first_reported_at     = least(coalesce(first_reported_at, r.created_at), r.created_at),
      last_reported_at      = greatest(coalesce(last_reported_at, r.created_at), r.created_at),
      dominant_issue_type   = coalesce(dominant_issue_type, r.issue_type),
      status = case
                 when e.status in ('resolved','expired') then e.status
                 when (unique_reporter_count + (case when v_is_new then 1 else 0 end))
                        >= v_verify_thresh then 'active'
                 else 'monitoring'
               end
  where e.id = v_event_id;

  return v_event_id;
end;
$$;


-- ----------------------------------------------------------------------------
-- Corroborate an appliance-damage report against a real outage cluster.
-- Links the report (and any claim built from it) to a power_loss event that
-- was active in the same area around the incident time. This link is what
-- lets the Phase-2 claim packet cite verified proof-of-event.
-- ----------------------------------------------------------------------------
create or replace function link_damage_to_event(p_report_id uuid)
returns uuid
language plpgsql
as $$
declare
  r              reports%rowtype;
  v_event_id     uuid;
  v_incident     timestamptz;
  v_window       interval := interval '12 hours';
begin
  select * into r from reports where id = p_report_id;
  if not found then
    return null;
  end if;

  -- Prefer a claim's incident_date if one exists; else the report time.
  select coalesce(c.incident_date, r.created_at)
  into v_incident
  from appliance_damage_claims c
  where c.report_id = p_report_id
  limit 1;

  v_incident := coalesce(v_incident, r.created_at);

  -- Find a power_loss cluster in the same area whose active span overlaps the
  -- incident (within the corroboration window).
  select id into v_event_id
  from outage_events
  where island = r.island
    and area = r.area
    and issue_family = 'power_loss'
    and v_incident between (coalesce(first_reported_at, created_at) - v_window)
                       and (coalesce(resolved_at, last_reported_at, now()) + v_window)
  order by abs(extract(epoch from (coalesce(last_reported_at, created_at) - v_incident)))
  limit 1;

  update reports set outage_event_id = v_event_id where id = p_report_id;

  update appliance_damage_claims
  set outage_event_id = v_event_id
  where report_id = p_report_id;

  return v_event_id;  -- may be null: no corroborating outage found (claim is weaker but still valid)
end;
$$;


-- ----------------------------------------------------------------------------
-- Expire stale reports and quiet clusters. Run on a schedule (pg_cron) e.g.
-- every 15 minutes:  select cron.schedule('expire','*/15 * * * *',
--                       $$ select expire_stale_reports() $$);
-- ----------------------------------------------------------------------------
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

  -- A cluster with nothing fresh for 6h drops to possibly_restored.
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


-- ----------------------------------------------------------------------------
-- Batched reconciler. link_report_to_cluster keeps live counts via cheap O(1)
-- increments; this restores the authoritative values (exact distinct-reporter
-- count, dominant issue type, and the member-report 'multiple_reports' display
-- flip) for every recently-active cluster. Amortized: a few hundred clusters
-- once a minute, not a full rescan on every single insert.
--
-- Schedule alongside expiry (pg_cron), e.g. every minute:
--   select cron.schedule('recompute','* * * * *',
--                         $$ select recompute_recent_events() $$);
-- ----------------------------------------------------------------------------
create or replace function recompute_recent_events()
returns void
language plpgsql
as $$
declare
  e record;
begin
  for e in
    select id from outage_events
    where status in ('active','monitoring','possibly_restored')
      and coalesce(last_reported_at, created_at) >= (now() - interval '6 hours')
  loop
    perform recompute_outage_event(e.id);
  end loop;
end;
$$;
