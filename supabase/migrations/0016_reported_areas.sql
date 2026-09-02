-- ============================================================================
-- LightWatch242 — 0016_reported_areas
-- Which island/area pairs have any report history at all.
--
-- The sitemap prunes area pages down to the ones that have something to say
-- (src/lib/server/sitemap.ts). That is a decision about the *whole* record,
-- so it cannot be made from a capped read: getAreaStats() pulls raw reports
-- with .limit(2000) and no ordering, and reports are never hard-deleted —
-- expiry only changes status — so the table grows past that cap and the rows
-- it returns become an arbitrary subset. An area whose reports all fell
-- outside that subset would silently drop out of the sitemap despite having
-- history, which is the opposite of what the pruning is for.
--
-- Grouping in Postgres makes the answer complete and small: at most one row
-- per populated area (a few hundred), whatever the report count. The scan is
-- already index-supported by idx_reports_area (island, area) from 0001.
--
-- Hidden reports do not count. They are off the map and out of every public
-- surface, so they must not be what earns an area a crawl slot.
--
-- Returns one jsonb value rather than a set of rows, following history_stats
-- (0009). A set-returning function is subject to PostgREST's max-rows setting
-- — a server-side cap this app does not control and cannot detect, which
-- would silently truncate the list and hand back the very bug this migration
-- exists to remove. Area names are free text (validate.ts accepts any
-- settlement up to 80 characters), so the group count has no hard ceiling to
-- fall back on. One row can't be truncated by a row limit.
--
-- Security invoker (the default) on purpose. The server calls this with the
-- service role; an anon caller reaches it under RLS, and 0002 grants no public
-- select on raw `reports`, so it returns nothing to the outside. search_path
-- is pinned per the 0011 hardening convention that covers every app function.
-- ============================================================================

create or replace function reported_areas()
returns jsonb
language sql
stable
set search_path = public
as $$
  select coalesce(
    jsonb_agg(jsonb_build_object('island', a.island, 'area', a.area)),
    '[]'::jsonb
  )
  from (
    select r.island, r.area
    from reports r
    where r.is_hidden = false
    group by r.island, r.area
  ) a
$$;
