-- ============================================================================
-- LightWatch242 — 0008_moderator_cluster_tools
-- Moderator tools for outage clusters:
--   * held_until      — "confirmed ongoing" hold; suspends auto-expiry while
--                       in the future (time-boxed so a forgotten hold can't
--                       strand a cluster — the map-legibility bug we just fixed)
--   * moderator_note  — a public note shown on the cluster (single latest;
--                       structured so a full timeline is an easy later add)
--   * moderator_update alerts — an opt-in broadcast of a note to the area's
--                       followers, reusing the 0006 alert outbox.
-- ============================================================================

alter table outage_events
  add column held_until       timestamptz,
  add column moderator_note   text,
  add column moderator_note_at timestamptz;

-- ----------------------------------------------------------------------------
-- Expiry must skip held clusters. Same body as 0007 (expire before demote)
-- plus a held_until guard on every event transition.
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

  -- Expire before demote (see 0007). Skip clusters under a moderator hold.
  update outage_events
  set status = 'expired'
  where status in ('active','monitoring','possibly_restored')
    and (held_until is null or held_until < now())
    and coalesce(last_reported_at, created_at) < (now() - interval '12 hours');

  update outage_events
  set status = 'possibly_restored'
  where status in ('active','monitoring')
    and (held_until is null or held_until < now())
    and coalesce(last_reported_at, created_at) < (now() - interval '6 hours');

  update reports
  set status = 'expired'
  where status in ('resolved','possibly_restored')
    and updated_at < (now() - interval '6 hours');

  update outage_events
  set status = 'expired'
  where status = 'resolved'
    and (held_until is null or held_until < now())
    and coalesce(resolved_at, updated_at) < (now() - interval '6 hours');
end;
$$;

-- ----------------------------------------------------------------------------
-- area_alerts: carry a note, allow the new kind, and let moderator_update
-- repeat (status alerts stay at-most-once per event/phone/kind).
-- ----------------------------------------------------------------------------
alter table area_alerts add column note text;

alter table area_alerts drop constraint area_alerts_kind_check;
alter table area_alerts add constraint area_alerts_kind_check
  check (kind in ('verified','possibly_restored','resolved','moderator_update'));

-- Replace the table-level unique with a partial index that excludes
-- moderator_update, so a moderator can post several updates over one outage.
alter table area_alerts drop constraint area_alerts_event_id_phone_kind_key;
create unique index area_alerts_status_uniq
  on area_alerts (event_id, phone, kind)
  where kind <> 'moderator_update';

-- The enqueue trigger only inserts status kinds, so point its ON CONFLICT at
-- the partial index (same columns + predicate).
create or replace function enqueue_area_alerts()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_kind text;
begin
  if new.status = old.status then
    return new;
  end if;

  if new.status = 'active' then
    v_kind := 'verified';
  elsif new.status = 'possibly_restored' and old.status = 'active' then
    v_kind := 'possibly_restored';
  elsif new.status = 'resolved' and old.status in ('active', 'possibly_restored') then
    v_kind := 'resolved';
  else
    return new;
  end if;

  insert into area_alerts (event_id, phone, island, area, kind, issue_type)
  select new.id, f.phone, new.island, new.area, v_kind, new.dominant_issue_type
  from area_followers f
  where f.island = new.island and f.area = new.area
  on conflict (event_id, phone, kind) where kind <> 'moderator_update' do nothing;

  return new;
end;
$$;
