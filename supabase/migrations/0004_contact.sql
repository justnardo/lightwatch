-- ============================================================================
-- LightWatch242 — 0004_contact
-- Contact-us messages. Written by the server (service role) via
-- /api/contact; read only in the admin panel. No client access at all,
-- consistent with the security model in 0002.
-- ============================================================================

create table contact_messages (
  id         uuid primary key default gen_random_uuid(),
  name       text not null,
  phone      text not null,
  email      text not null,
  topic      text not null default 'general',   -- general|report_problem|partnership|media|other
  message    text not null,
  is_read    boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),

  constraint contact_messages_topic_chk
    check (topic in ('general','report_problem','partnership','media','other'))
);

create index idx_contact_created on contact_messages (created_at desc);
create index idx_contact_unread  on contact_messages (is_read) where is_read = false;

create trigger trg_contact_messages_updated
  before update on contact_messages
  for each row execute function set_updated_at();

-- RLS on, no policies: deny-by-default for anon/authenticated.
-- The service role (server routes) bypasses RLS.
alter table contact_messages enable row level security;
