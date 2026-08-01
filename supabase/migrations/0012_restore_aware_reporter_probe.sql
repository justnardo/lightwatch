-- 0012: Don't let a restoration signal mask a reporter's later outage report.
--
-- link_report_to_cluster()'s "have we seen this reporter before?" probe looked
-- at every non-hidden row on the cluster, including resolved ones. So if
-- someone sent a "[Power restored]" signal (stored resolved) and the power
-- then went out again inside the same cluster window, their real outage report
-- found that resolved row, set v_is_new = false, and never incremented the
-- unique-reporter count. The cluster could sit one reporter short of
-- verification until the reconciliation pass ran.
--
-- Both probes now ignore resolved rows, matching recompute_outage_event() and
-- the TypeScript clustering engine: restoration signals are context, never
-- reporter identity for an outage.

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
