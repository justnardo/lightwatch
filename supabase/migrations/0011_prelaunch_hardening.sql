-- 0011: Pre-launch hardening and data-integrity fixes.
--
-- 1. Alert outbox retries: failed sends are requeued (bounded) instead of
--    silently lost — drainAlerts marks rows sent on claim, so a delivery
--    failure needs a way back into the queue.
-- 2. Verification counts outage EVIDENCE only: corroborated appliance-damage
--    reports (linked for claims, not testimony) and restoration signals
--    (status 'resolved', created for "[Power restored]" reports) no longer
--    count toward report/unique-reporter rollups, extend last_reported_at,
--    or promote a cluster to verified. Mirrors clustering.ts.
-- 3. Restoration signals never start a new cluster.
-- 4. Advisor hardening: pin search_path on all app functions; revoke client
--    EXECUTE on trigger/utility SECURITY DEFINER functions.

-- ---------------------------------------------------------------------------
-- 1. Bounded alert retries
-- ---------------------------------------------------------------------------
alter table area_alerts add column if not exists attempts integer not null default 0;

create or replace function requeue_area_alert(p_alert_id uuid)
returns void
language sql
set search_path = public
as $$
  update area_alerts
  set sent_at = null,
      attempts = attempts + 1
  where id = p_alert_id
    and attempts < 2;  -- 3 total tries, then the alert stays consumed
$$;

-- ---------------------------------------------------------------------------
-- 2. Recompute counts outage evidence only
-- ---------------------------------------------------------------------------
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

-- ---------------------------------------------------------------------------
-- 3. Cluster attachment: restoration signals attach for context but never
--    count, extend freshness, or start a cluster.
-- ---------------------------------------------------------------------------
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
begin
  select * into r from reports where id = p_report_id;
  if not found then
    return null;
  end if;

  -- Damage reports don't form outage clusters; they get corroborated.
  if r.issue_family = 'appliance_damage' then
    return link_damage_to_event(p_report_id);
  end if;

  -- Restoration signals ("[Power restored]" reports, stored resolved) are
  -- context, not outage evidence.
  v_is_restore := (r.status = 'resolved');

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

  if v_event_id is null then
    -- "Power came back" with no known outage is not an outage: no cluster.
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

  -- Restores attach without touching counts, freshness, or status.
  if v_is_restore then
    return v_event_id;
  end if;

  -- Is this a reporter the cluster hasn't seen? Indexed probe, not a full scan.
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

-- ---------------------------------------------------------------------------
-- 4. Advisor hardening: pinned search_path + no client EXECUTE on
--    trigger/utility functions (they are invoked by triggers or the service
--    role only; is_admin stays executable because RLS policies evaluate it).
-- ---------------------------------------------------------------------------
-- Only functions this repo creates (0001-0010). Platform-managed functions are
-- deliberately untouched: rls_auto_enable() is Supabase's own event trigger,
-- it already pins search_path, and naming it here would abort the whole
-- migration on a fresh database built from these files.
alter function set_updated_at() set search_path = public;
alter function link_damage_to_event(uuid) set search_path = public;
alter function recompute_recent_events() set search_path = public;
alter function expire_stale_reports() set search_path = public;
alter function history_stats(integer) set search_path = public;
alter function enqueue_area_alerts() set search_path = public;
alter function is_admin() set search_path = public;

revoke execute on function enqueue_area_alerts() from anon, authenticated;
revoke execute on function requeue_area_alert(uuid) from anon, authenticated;
