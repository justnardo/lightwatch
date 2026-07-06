-- ============================================================================
-- LightWatch242 — 0005_notices
-- Admin-curated public notices (e.g. relaying official BPL announcements
-- with a link back to the source). Shown as a ticker on the live map.
--
-- Written only by admins through server routes (service role). Publicly
-- readable — the whole point is broadcasting them.
-- ============================================================================

create table notices (
  id         uuid primary key default gen_random_uuid(),
  text       text not null,
  link_url   text,
  is_active  boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index idx_notices_active on notices (is_active, created_at desc);

create trigger trg_notices_updated
  before update on notices
  for each row execute function set_updated_at();

alter table notices enable row level security;

-- Anyone may read active notices; only the service role writes.
create policy notices_public_read on notices
  for select to anon, authenticated
  using (is_active = true);
