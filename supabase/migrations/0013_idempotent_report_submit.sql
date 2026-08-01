-- 0013: Make report submission idempotent so a lost response can't become a
-- second "reporter".
--
-- The offline queue (src/lib/offlineQueue.ts) retries a report whenever fetch()
-- throws. But fetch() throwing does not mean the server never saw the request —
-- during an outage (dead router, congested tower) the far more common failure
-- is that the request landed, the row was written, and the RESPONSE was lost on
-- the way back. The client then re-sent it and a duplicate row appeared.
--
-- Worse, the lost response also carried the Set-Cookie that establishes the
-- anonymous session, so the retry arrived with no cookie and was issued a fresh
-- session id. Both existing guards therefore missed it:
--   - the bare-confirm absorber (hasRecentAreaReport) keys on session id
--   - unique_reporter_count counts distinct sessions
-- so one person reporting once was displayed as two neighbours independently
-- confirming, which at the verification threshold would mint a VERIFIED cluster
-- and fan alerts out to every follower of that area.
--
-- The client now mints one uuid per report attempt and reuses it across every
-- retry of that same report, so the second write collides here instead of
-- inserting. Nullable and unenforced when absent: WhatsApp, admin and API
-- reports don't carry one, and old clients keep working.

alter table reports add column if not exists client_report_id uuid;

comment on column reports.client_report_id is
	'Client-generated idempotency key, stable across retries of one report attempt. Null for sources that do not supply one (whatsapp, admin, api).';

create unique index if not exists reports_client_report_id_key
	on reports (client_report_id)
	where client_report_id is not null;
