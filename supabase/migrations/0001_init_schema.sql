-- ============================================================================
-- LightWatch242 — 0001_init_schema
-- Core tables, indexes, and triggers.
--
-- Apply order within this file follows FK dependencies:
--   outage_events -> reports -> report_evidence / appliance_damage_claims
--   (standalone: area_stats, whatsapp_sessions, admin_users)
--
-- gen_random_uuid() is available by default on Supabase (pgcrypto is
-- pre-installed). No extension block is required. PostGIS is intentionally
-- NOT used for the MVP; lat/lng are stored as numeric and proximity is
-- computed in the clustering function / edge function. See the commented
-- PostGIS upgrade note at the bottom of this file.
-- ============================================================================


-- ----------------------------------------------------------------------------
-- Shared trigger function: keep updated_at current on any UPDATE.
-- ----------------------------------------------------------------------------
create or replace function set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;


-- ----------------------------------------------------------------------------
-- outage_events
-- Verified / grouped clusters. Created first because reports references it.
-- Clusters form per issue_family (power_loss, streetlight) — never per exact
-- issue_type — so one street problem does not fragment into weak clusters.
-- ----------------------------------------------------------------------------
create table outage_events (
  id                    uuid primary key default gen_random_uuid(),
  island                text not null,
  area                  text not null,
  center_latitude       numeric,
  center_longitude      numeric,
  issue_family          text not null,                    -- 'power_loss' | 'streetlight'
  dominant_issue_type   text,                             -- most-reported specific type, for display
  status                text not null default 'active',   -- active|monitoring|possibly_restored|resolved|expired
  report_count          integer not null default 0,       -- raw submissions
  unique_reporter_count integer not null default 0,       -- DISTINCT reporters — drives verification
  first_reported_at     timestamptz,
  last_reported_at      timestamptz,
  resolved_at           timestamptz,
  created_at            timestamptz not null default now(),
  updated_at            timestamptz not null default now(),

  constraint outage_events_issue_family_chk
    check (issue_family in ('power_loss', 'streetlight')),
  constraint outage_events_status_chk
    check (status in ('active','monitoring','possibly_restored','resolved','expired'))
);

create index idx_outage_events_area      on outage_events (island, area, issue_family);
create index idx_outage_events_status    on outage_events (status);
create index idx_outage_events_last_rep  on outage_events (last_reported_at desc);

create trigger trg_outage_events_updated
  before update on outage_events
  for each row execute function set_updated_at();


-- ----------------------------------------------------------------------------
-- reports
-- Individual community reports (web + whatsapp + admin + api).
--
-- FK on-delete rationale:
--   outage_event_id -> outage_events ON DELETE SET NULL
--   Deleting/merging a cluster must never delete the underlying citizen
--   reports. The report survives and simply becomes unclustered.
--
-- Note: normal moderation uses the is_hidden soft-delete flag, NOT hard
-- DELETE. Hard deletes should be rare, which keeps on-delete stakes low.
-- ----------------------------------------------------------------------------
create table reports (
  id                 uuid primary key default gen_random_uuid(),
  reporter_id        uuid,                                -- optional auth user
  session_id         text,                                -- anon web/whatsapp session key (for de-dup + rate limits)
  source             text not null,                       -- web|whatsapp|admin|api
  issue_type         text not null,                       -- specific symptom
  issue_family       text not null,                       -- clustering key (power_loss|streetlight|appliance_damage)
  outage_event_id    uuid references outage_events(id) on delete set null,
  island             text not null,
  area               text not null,
  latitude           numeric,                             -- exact; NEVER exposed to public directly (see 0002 view)
  longitude          numeric,
  location_precision text not null default 'approximate', -- approximate|exact|area_only
  description        text,
  status             text not null default 'reported',    -- reported|multiple_reports|possibly_restored|resolved|expired
  photo_urls         text[],
  evidence_urls      text[],
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now(),
  expires_at         timestamptz,                         -- auto-expire unless re-confirmed
  is_flagged         boolean not null default false,
  is_hidden          boolean not null default false,      -- soft-delete / moderation

  constraint reports_source_chk
    check (source in ('web','whatsapp','admin','api')),
  constraint reports_issue_type_chk
    check (issue_type in ('power_outage','flickering_power','low_voltage',
                          'broken_streetlight','grid_issue','appliance_damage')),
  constraint reports_issue_family_chk
    check (issue_family in ('power_loss','streetlight','appliance_damage')),
  constraint reports_status_chk
    check (status in ('reported','multiple_reports','possibly_restored','resolved','expired'))
);

create index idx_reports_area          on reports (island, area);
create index idx_reports_created        on reports (created_at desc);
create index idx_reports_event          on reports (outage_event_id);
create index idx_reports_status         on reports (status);
create index idx_reports_hidden         on reports (is_hidden);
create index idx_reports_session        on reports (session_id);
create index idx_reports_reporter       on reports (reporter_id);
-- Composite index that matches the clustering query shape
-- (find recent same-family reports in the same area):
create index idx_reports_cluster_scan   on reports (issue_family, area, created_at desc)
  where is_hidden = false;

create trigger trg_reports_updated
  before update on reports
  for each row execute function set_updated_at();


-- ----------------------------------------------------------------------------
-- report_evidence
-- Photos, videos, receipts, estimates, technician letters.
--
-- FK: report_id -> reports ON DELETE CASCADE (evidence belongs to its report).
--
-- is_public gates what the public map may show. Outage/streetlight photos can
-- be public; damage-claim receipts and technician letters stay private.
-- ----------------------------------------------------------------------------
create table report_evidence (
  id            uuid primary key default gen_random_uuid(),
  report_id     uuid not null references reports(id) on delete cascade,
  file_url      text not null,
  file_type     text,
  evidence_type text,                                     -- photo|video|receipt|repair_estimate|technician_letter|claim_document|other
  is_public     boolean not null default false,          -- only true items may appear on the public map
  uploaded_at   timestamptz not null default now(),

  constraint report_evidence_type_chk
    check (evidence_type is null or evidence_type in
      ('photo','video','receipt','repair_estimate','technician_letter','claim_document','other'))
);

create index idx_report_evidence_report on report_evidence (report_id);
create index idx_report_evidence_public on report_evidence (is_public);


-- ----------------------------------------------------------------------------
-- appliance_damage_claims
-- Structured damage detail + the corroboration link.
--
-- FK on-delete rationale:
--   report_id       -> reports        ON DELETE SET NULL
--   outage_event_id -> outage_events  ON DELETE SET NULL
--   A claim is a valuable, PII-bearing record with its own captured evidence.
--   Deleting the origin report or the cluster must NOT destroy the claim; it
--   simply loses the live link (the captured fields remain intact).
--
-- Contains PII (name, phone, email, account/meter numbers) -> NO public read
-- (enforced in 0002_rls).
-- ----------------------------------------------------------------------------
create table appliance_damage_claims (
  id                     uuid primary key default gen_random_uuid(),
  report_id              uuid references reports(id) on delete set null,
  outage_event_id        uuid references outage_events(id) on delete set null, -- proof-of-event
  claimant_name          text,
  contact_phone          text,
  contact_email          text,
  utility_account_number text,
  meter_number           text,
  incident_date          timestamptz,
  appliance_type         text,
  brand                  text,
  model                  text,
  serial_number          text,
  estimated_value        numeric,
  repair_cost            numeric,
  replacement_cost       numeric,
  bpl_reference_number   text,
  has_repair_estimate    boolean not null default false,
  has_receipt            boolean not null default false,
  has_photos             boolean not null default false,
  claim_packet_generated boolean not null default false,
  created_at             timestamptz not null default now(),
  updated_at             timestamptz not null default now()
);

create index idx_claims_report on appliance_damage_claims (report_id);
create index idx_claims_event  on appliance_damage_claims (outage_event_id);

create trigger trg_claims_updated
  before update on appliance_damage_claims
  for each row execute function set_updated_at();


-- ----------------------------------------------------------------------------
-- area_stats
-- Aggregated, non-sensitive area rollups (safe to expose publicly).
-- One row per (island, area).
-- ----------------------------------------------------------------------------
create table area_stats (
  id                       uuid primary key default gen_random_uuid(),
  island                   text not null,
  area                     text not null,
  total_reports            integer not null default 0,
  active_reports           integer not null default 0,
  resolved_reports         integer not null default 0,
  appliance_damage_reports integer not null default 0,
  last_reported_at         timestamptz,
  updated_at               timestamptz not null default now(),

  constraint area_stats_area_uniq unique (island, area)
);

create trigger trg_area_stats_updated
  before update on area_stats
  for each row execute function set_updated_at();


-- ----------------------------------------------------------------------------
-- whatsapp_sessions
-- Transient conversation state for the reporting flow. Contains phone numbers
-- and draft content -> SERVICE ROLE ONLY (no public/anon access, see 0002).
-- ----------------------------------------------------------------------------
create table whatsapp_sessions (
  id              uuid primary key default gen_random_uuid(),
  phone_number    text not null,
  current_step    text,
  draft_report    jsonb,
  last_message_at timestamptz not null default now(),
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),

  constraint whatsapp_sessions_phone_uniq unique (phone_number)
);

create index idx_whatsapp_last_msg on whatsapp_sessions (last_message_at desc);

create trigger trg_whatsapp_sessions_updated
  before update on whatsapp_sessions
  for each row execute function set_updated_at();


-- ----------------------------------------------------------------------------
-- admin_users
-- Platform admins / moderators. Referenced against Supabase Auth users.
-- ----------------------------------------------------------------------------
create table admin_users (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null references auth.users(id) on delete cascade,
  role       text not null default 'moderator',           -- owner|admin|moderator|viewer
  created_at timestamptz not null default now(),

  constraint admin_users_user_uniq unique (user_id),
  constraint admin_users_role_chk
    check (role in ('owner','admin','moderator','viewer'))
);

create index idx_admin_users_user on admin_users (user_id);


-- ----------------------------------------------------------------------------
-- Optional PostGIS upgrade (NOT applied in MVP)
-- If proximity clustering in SQL becomes a bottleneck, enable PostGIS and add
-- a geography column + GiST index, then cluster with ST_DWithin:
--
--   create extension if not exists postgis;
--   alter table reports add column geo geography(Point, 4326);
--   update reports set geo = st_setsrid(st_makepoint(longitude, latitude),4326)::geography
--     where latitude is not null and longitude is not null;
--   create index idx_reports_geo on reports using gist (geo);
-- ----------------------------------------------------------------------------
