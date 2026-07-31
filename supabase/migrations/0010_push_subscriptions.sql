-- 0010: Web-push subscriptions for area alerts.
--
-- A browser that enables area notifications stores its PushSubscription here,
-- keyed by a hash of the endpoint, and follows areas through the existing
-- area_followers table with the synthetic phone `push:<id>`. The 0006 alert
-- trigger therefore fans out to push devices with no changes — drainAlerts()
-- routes `push:` phones to the web-push sender instead of WhatsApp.

create table if not exists push_subscriptions (
	id text primary key,
	subscription jsonb not null,
	created_at timestamptz not null default now()
);

-- Server-only surface: RLS on with no client policies, same as the other
-- write tables — every read/write goes through the service role.
alter table push_subscriptions enable row level security;
