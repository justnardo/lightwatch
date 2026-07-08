-- ============================================================================
-- LightWatch242 — 0006_area_alerts
-- "Follow my area" over WhatsApp: follower registry + alert outbox.
--
-- Followers get at most three messages per outage event, driven by cluster
-- status transitions (mirrors alertKindFor() in src/lib/server/alerts.ts —
-- keep the two in sync):
--   → active                                : 'verified'
--   active → possibly_restored              : 'possibly_restored'
--   active|possibly_restored → resolved     : 'resolved'
--
-- The trigger below enqueues into area_alerts on every status change, so it
-- catches transitions regardless of origin (report insert RPC, pg_cron
-- maintenance, admin action). The app drains unsent rows and sends them via
-- the WhatsApp Cloud API (src/lib/server/alerts.ts). The unique constraint
-- makes delivery at-most-once per (event, phone, kind) even when statuses
-- flap (e.g. possibly_restored → active → possibly_restored).
--
-- PRIVACY: phone numbers are PII. RLS is enabled with NO client policies —
-- these tables are service-role only, same posture as whatsapp_sessions.
-- ============================================================================

create table area_followers (
  id         uuid primary key default gen_random_uuid(),
  phone      text not null,
  island     text not null,
  area       text not null,
  created_at timestamptz not null default now(),
  unique (phone, island, area)
);

create index idx_area_followers_area on area_followers (island, area);
create index idx_area_followers_phone on area_followers (phone);

create table area_alerts (
  id         uuid primary key default gen_random_uuid(),
  event_id   uuid not null references outage_events(id) on delete cascade,
  phone      text not null,
  island     text not null,
  area       text not null,
  kind       text not null check (kind in ('verified', 'possibly_restored', 'resolved')),
  issue_type text,
  created_at timestamptz not null default now(),
  sent_at    timestamptz,
  unique (event_id, phone, kind)
);

create index idx_area_alerts_pending on area_alerts (created_at) where sent_at is null;

-- ----------------------------------------------------------------------------
-- Enqueue alerts whenever an outage event's status changes.
-- ----------------------------------------------------------------------------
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
  on conflict (event_id, phone, kind) do nothing;

  return new;
end;
$$;

create trigger trg_outage_events_area_alerts
  after update of status on outage_events
  for each row execute function enqueue_area_alerts();

-- ----------------------------------------------------------------------------
-- RLS: service-role only. No client-facing policies on purpose.
-- ----------------------------------------------------------------------------
alter table area_followers enable row level security;
alter table area_alerts    enable row level security;
