# LightWatch.bs — Phase 1 MVP Build Design

**Date:** 2026-07-06
**Status:** Approved by Nardo G
**Parent spec:** `docs/foundation/LightWatch_Project_Foundation.md` (Revision 2)

## Summary

Build the full Phase 1 MVP of LightWatch.bs — a WhatsApp-first, web-supported
community power outage and streetlight reporting platform for The Bahamas —
as a SvelteKit application that runs immediately in **demo mode** (no keys
required) and switches to **live Supabase mode** the moment credentials are
added to `.env`.

## Decisions made in this session

1. **Demo mode first.** The app must run fully (map, reporting, clustering,
   admin) with zero external services. Supabase activation is config-only.
2. **Scope: full Phase 1.** Public map, web report form, admin moderation,
   WhatsApp webhook state machine, migrations, legal pages. The Phase 2 claim
   packet generator is explicitly out of scope (basic appliance-damage intake
   stays in, per the foundation doc).
3. **Git:** local repo with incremental commits; GitHub publish instructions
   in README (gh CLI not installed on this machine).

## Architecture

### Stack

- SvelteKit 2 + Svelte 5 + TypeScript
- Tailwind CSS 4
- Leaflet.js (OpenStreetMap tiles)
- Supabase (Postgres, Auth, Storage, Realtime) when live
- Vercel-ready deployment

### Data provider abstraction

All data access flows through a `DataProvider` interface defined in
`src/lib/server/data/provider.ts`:

- `listPublicReports`, `createReport`, `listOutageEvents`, `getAreaStats`,
  admin operations (`resolve`, `hide`, `flag`, `merge`), WhatsApp session
  get/set, evidence attach.
- `DemoProvider` (`demo.ts`): in-memory store seeded with realistic New
  Providence data. Clustering logic implemented in TypeScript mirroring the
  SQL functions in `supabase/migrations/0003_clustering.sql` — same tunables
  (3h window, 3 unique reporters, issue-family grouping).
- `SupabaseProvider` (`supabase.ts`): service-role client, server-side only;
  calls the same SQL functions the migrations define.
- Selection: `SupabaseProvider` iff `PUBLIC_SUPABASE_URL` +
  `SUPABASE_SERVICE_ROLE_KEY` are present; otherwise `DemoProvider`.
  A visible "Demo data" badge renders in the UI when in demo mode.

### Security model (from foundation doc, unchanged)

- All writes go through server routes; no client-side Supabase writes.
- Clients read only rounded/safe surfaces (`public_reports` view, clusters).
- Rate limiting per session/phone at the API route layer.
- Admin gated by passcode in demo (`ADMIN_PASSCODE` env, default `lightwatch-demo`)
  and Supabase Auth + `admin_users` when live.

### Pages

| Route | Purpose |
|---|---|
| `/` | Public Leaflet map: pulsing verified clusters, rounded single-report pins, status legend, filters, live stats strip, disclaimer banner |
| `/report` | Mobile-first report wizard: 6 issue types, island/area selection, device geolocation (rounded client-side), photo upload, duplicate warning |
| `/dashboard` | Area trends: most affected areas, recent activity, counts by type/status |
| `/admin` | Moderation: queue, flag/hide/resolve/merge, cluster overview (passcode-gated) |
| `/about`, `/privacy` | Positioning, disclaimer (not affiliated with BPL), privacy notice |

### API routes

| Route | Purpose |
|---|---|
| `POST/GET /api/reports` | Create (validated, rate-limited) / list public reports |
| `POST /api/clustering/run` | Run cluster formation + expiry (also runs post-insert) |
| `POST /api/evidence/upload` | Attach photo evidence |
| `GET/POST /api/whatsapp/webhook` | Meta verification handshake + menu-driven state machine (island → area → issue → status → photo/note → confirm) writing to the same provider. Transport-agnostic; Cloud API connects via env vars later |
| `POST /api/admin/*` | Admin actions, passcode/auth-gated |

### Branding

Navy `#1B2A6B`, gold `#F5A800`, sky `#29ABE2` from the provided logo; logo and
favicon in `static/`; neutral-with-teeth copy tone ("community record", never
anti-BPL, clear non-affiliation disclaimer).

### Database

The three provided SQL files become `supabase/migrations/0001_init_schema.sql`,
`0002_rls.sql`, `0003_clustering.sql` unchanged in logic. Originals preserved
under `docs/foundation/`.

## Error handling

- API routes validate input (issue types, islands, coordinates in Bahamas
  bounding box) and return structured JSON errors.
- Rate limit: max 5 reports per session per hour (429 with retry message).
- Map degrades gracefully without network tiles; demo badge always visible in
  demo mode.

## Testing

- Vitest unit tests for the clustering engine (family grouping, unique-reporter
  verification, expiry) and report validation.
- Manual verification via dev server + Playwright screenshots of map, report
  flow, and admin.

## Out of scope (Phase 2+)

Claim packet generator, notifications/follows, historical archive charts
beyond basic dashboard, reputation scores, PWA, multi-island moderators.
