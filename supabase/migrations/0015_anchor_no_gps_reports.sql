-- ============================================================================
-- LightWatch242 — 0015_anchor_no_gps_reports
-- Stop no-GPS reports (one-tap confirms, WhatsApp) from landing kilometres
-- from the outage they confirm.
--
-- Launch bug: the one-tap "my power is out too" confirm posts a report with
-- no coordinates. createReport() anchored it via fallbackCoords(), which for
-- a free-text area (no curated centroid) is the ISLAND centroid + a
-- name-hash jitter — a Mermaid Blvd confirmation drew its pin in the middle
-- of Nassau, ~3 km from the street, and reporters rightly called the map
-- wrong.
--
-- Fix, in three parts:
--   1. reports.location_source records how coordinates were obtained:
--        'device' — the reporter's client sent them (GPS or geocoded
--                   address); real position evidence
--        'area'   — server fallback to the area/island centroid; a display
--                   guess, never evidence
--        'anchor' — no fix, but the report joined an existing cluster and
--                   was pinned to that cluster's centre
--   2. link_report_to_cluster() re-anchors a non-device report to the
--      centre of the cluster it joins ("same outage as this one").
--   3. recompute_outage_event() keeps the cluster centre as the average of
--      DEVICE-located member evidence only (rounded to the published ~11 m
--      grid), so guesses never drag a cluster and a real fix arriving after
--      a fallback-placed first report pulls the cluster to the truth.
-- Mirrored in src/lib/server/data/*.ts and src/lib/server/clustering.ts.
--
-- Existing rows default to 'device': historical fallback rows can't be told
-- apart retroactively, and 'device' keeps their (already displayed)
-- behaviour unchanged.
-- ============================================================================

alter table reports
  add column location_source text not null default 'device'
    check (location_source in ('device','area','anchor'));

-- ----------------------------------------------------------------------------
-- Same body as 0012 plus the re-anchor step after linking.
-- ----------------------------------------------------------------------------
create or replace function link_report_to_cluster(p_report_id uuid)
returns uuid
language plpgsql
set search_path = public
as $$
declare
  r               reports%rowtype;
  v_event_id      uuid;
  v_window        interval := interval '3 hours';
  v_is_new        boolean;
  v_verify_thresh integer := 3;
  v_is_restore    boolean;
  v_joined_existing boolean := false;
begin
  select * into r from reports where id = p_report_id;
  if not found then
    return null;
  end if;

  if r.issue_family = 'appliance_damage' then
    return link_damage_to_event(p_report_id);
  end if;

  v_is_restore := (r.status = 'resolved');

  select id into v_event_id
  from outage_events
  where island = r.island
    and area = r.area
    and issue_family = r.issue_family
    and status in ('active','monitoring','possibly_restored')
    and coalesce(last_reported_at, created_at) >= (now() - v_window)
  order by coalesce(last_reported_at, created_at) desc
  limit 1;

  v_joined_existing := v_event_id is not null;

  if v_event_id is null then
    if v_is_restore then
      return null;
    end if;
    insert into outage_events (island, area, issue_family,
                               center_latitude, center_longitude, status)
    values (r.island, r.area, r.issue_family,
            r.latitude, r.longitude, 'monitoring')
    returning id into v_event_id;
  end if;

  update reports set outage_event_id = v_event_id where id = p_report_id;

  -- A report without a device fix that joins an existing cluster is someone
  -- saying "same outage as this one" — pin it to the cluster it confirms,
  -- not to the island-centroid guess.
  if v_joined_existing and r.location_source <> 'device' then
    update reports
    set latitude        = e.center_latitude,
        longitude       = e.center_longitude,
        location_source = 'anchor'
    from outage_events e
    where reports.id = p_report_id
      and e.id = v_event_id
      and e.center_latitude is not null;
  end if;

  if v_is_restore then
    return v_event_id;
  end if;

  -- Prior OUTAGE-EVIDENCE rows only: a resolved row is a restoration signal,
  -- not proof this person already testified to the outage.
  if r.reporter_id is not null then
    v_is_new := not exists (
      select 1 from reports
      where outage_event_id = v_event_id and reporter_id = r.reporter_id
        and id <> p_report_id and is_hidden = false and status <> 'resolved'
    );
  elsif r.session_id is not null then
    v_is_new := not exists (
      select 1 from reports
      where outage_event_id = v_event_id and session_id = r.session_id
        and id <> p_report_id and is_hidden = false and status <> 'resolved'
    );
  else
    v_is_new := true;
  end if;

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
-- Same body as 0014 plus the centre recompute from device-located evidence.
-- ----------------------------------------------------------------------------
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
  v_lat            numeric;
  v_lng            numeric;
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

  -- Centre = average of DEVICE-located member evidence, rounded to the
  -- published ~11 m grid. Fallback/anchored coordinates are display guesses
  -- and never move a cluster; with no device fixes the centre stays put.
  select round(avg(latitude)::numeric, 4), round(avg(longitude)::numeric, 4)
  into v_lat, v_lng
  from reports
  where outage_event_id = p_event_id
    and is_hidden = false
    and issue_family <> 'appliance_damage'
    and status <> 'resolved'
    and location_source = 'device'
    and latitude is not null
    and longitude is not null;

  update outage_events e
  set report_count          = coalesce(v_reports, 0),
      unique_reporter_count = coalesce(v_unique, 0),
      first_reported_at     = v_first,
      last_reported_at      = v_last,
      dominant_issue_type   = v_dominant,
      center_latitude       = coalesce(v_lat, e.center_latitude),
      center_longitude      = coalesce(v_lng, e.center_longitude),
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
