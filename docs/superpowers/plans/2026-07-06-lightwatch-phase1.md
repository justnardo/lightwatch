# LightWatch.bs Phase 1 MVP Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Ship the full Phase 1 LightWatch.bs MVP — public outage map, web reporting, admin moderation, WhatsApp webhook state machine — running in demo mode with zero external services, Supabase-ready via config.

**Architecture:** SvelteKit app where all data access goes through a `DataProvider` interface. `DemoProvider` (in-memory, seeded, TS clustering engine mirroring the SQL) is the default; `SupabaseProvider` activates when env keys exist. All writes are server-side; clients only ever see rounded coordinates.

**Tech Stack:** SvelteKit 2, Svelte 5 (runes), TypeScript, Tailwind CSS 4, Leaflet 1.9, Vitest, Supabase JS v2.

## Global Constraints

- Brand colors: navy `#1B2A6B`, gold `#F5A800`, sky `#29ABE2`.
- Copy tone: neutral community record; every public page shows "not affiliated with Bahamas Power and Light" disclaimer.
- Coordinates shown publicly are rounded to 3 decimals (~110 m).
- Clustering tunables: 3-hour window, 3 unique reporters to verify, group by `issue_family` never `issue_type`.
- Rate limit: 5 reports/session/hour.
- Bahamas bounding box for coordinate validation: lat 20.9–27.3, lng −79.6–−72.7.
- Node 22, npm. App lives at repo root.

---

### Task 1: Scaffold project, branding, static assets

**Files:** Create SvelteKit project at repo root (`npx sv create`), add Tailwind 4, Leaflet, Vitest. Move `Light Watch Logo.png` → `static/logo.png`, `Light Watch Favicon.png` → `static/favicon.png`. Configure `app.html` (title, favicon, theme color `#1B2A6B`). Add brand tokens to `src/app.css` (`--color-navy` etc. via Tailwind 4 `@theme`).

**Steps:**
- [ ] `npx sv create . --template minimal --types ts` (add tailwindcss, vitest via sv add or manual)
- [ ] `npm i leaflet @supabase/supabase-js && npm i -D @types/leaflet`
- [ ] Wire branding assets + app.html + app.css theme tokens
- [ ] `npm run dev` smoke check, `npm run check` passes
- [ ] Commit `chore: scaffold SvelteKit app with Tailwind, Leaflet, branding`

### Task 2: Domain types + constants

**Files:** Create `src/lib/types.ts`, `src/lib/constants.ts`.

**Produces (exact):**
```ts
// types.ts
export type IssueType = 'power_outage'|'flickering_power'|'low_voltage'|'broken_streetlight'|'grid_issue'|'appliance_damage';
export type IssueFamily = 'power_loss'|'streetlight'|'appliance_damage';
export type ReportStatus = 'reported'|'possibly_restored'|'resolved'|'expired';
export type EventStatus = 'active'|'monitoring'|'possibly_restored'|'resolved'|'expired';
export type ReportSource = 'web'|'whatsapp'|'admin'|'api';
export interface Report { id: string; sessionId: string; source: ReportSource; issueType: IssueType; issueFamily: IssueFamily; outageEventId: string|null; island: string; area: string; latitude: number|null; longitude: number|null; description: string|null; status: ReportStatus; photoUrls: string[]; createdAt: string; updatedAt: string; expiresAt: string; isFlagged: boolean; isHidden: boolean; }
export interface PublicReport { id: string; issueType: IssueType; issueFamily: IssueFamily; outageEventId: string|null; island: string; area: string; latitude: number|null; longitude: number|null; description: string|null; status: ReportStatus; createdAt: string; }
export interface OutageEvent { id: string; island: string; area: string; centerLatitude: number|null; centerLongitude: number|null; issueFamily: Exclude<IssueFamily,'appliance_damage'>; dominantIssueType: IssueType|null; status: EventStatus; reportCount: number; uniqueReporterCount: number; firstReportedAt: string|null; lastReportedAt: string|null; resolvedAt: string|null; }
export interface AreaStat { island: string; area: string; totalReports: number; activeReports: number; resolvedReports: number; applianceDamageReports: number; lastReportedAt: string|null; }
export interface WhatsAppSession { phoneNumber: string; currentStep: string; draftReport: Record<string, unknown>; lastMessageAt: string; }
export interface NewReportInput { sessionId: string; source: ReportSource; issueType: IssueType; island: string; area: string; latitude?: number|null; longitude?: number|null; description?: string|null; photoUrls?: string[]; }
```
`constants.ts`: `ISSUE_TYPES` (labels + emoji), `familyOf(issueType)`, `ISLANDS` (New Providence first, then Family Islands), `NP_AREAS` (~30 real Nassau areas: Pinewood, Carmichael, Fox Hill, Cable Beach, ...), `BAHAMAS_BOUNDS`, `NASSAU_CENTER = [25.0443, -77.3504]`, `roundCoord(n)` (3 decimals), status label/color maps, `CLUSTER_WINDOW_HOURS=3`, `VERIFY_THRESHOLD=3`, `REPORT_TTL_HOURS=12`.

- [ ] Write files, `npm run check`, commit `feat: domain types and Bahamas constants`

### Task 3: Clustering engine (TDD)

**Files:** Create `src/lib/server/clustering.ts`, Test `src/lib/server/clustering.test.ts`.

**Produces (exact):**
```ts
export function assignToEvent(report: Report, events: OutageEvent[], now: Date): OutageEvent|null; // open event, same island+area+family, lastReportedAt within 3h — else null
export function recomputeEvent(event: OutageEvent, members: Report[]): OutageEvent; // rollups + promote monitoring→active at >=3 unique sessionIds; never demote resolved/expired
export function expireStale(reports: Report[], events: OutageEvent[], now: Date): void; // mutate: reports past expiresAt → 'expired'; events with lastReportedAt older than window*2 → 'expired'/'possibly_restored' per SQL logic
```
Tests: power_outage + flickering in same area merge into one power_loss event; streetlight stays separate; appliance_damage never creates an event but links to overlapping power_loss event; 3 reports from same sessionId → uniqueReporterCount 1 (stays `monitoring`); 3 distinct sessions → `active`; expiry transitions.

- [ ] Write failing tests → run (`npx vitest run`) → implement → pass → commit `feat: clustering engine with unique-reporter verification`

### Task 4: DataProvider interface + DemoProvider + seed

**Files:** Create `src/lib/server/data/provider.ts` (interface + `getProvider()` selector), `src/lib/server/data/demo.ts`, `src/lib/server/data/seed.ts`. Test `src/lib/server/data/demo.test.ts`.

**Produces (exact):**
```ts
export interface DataProvider {
  mode: 'demo'|'supabase';
  listPublicReports(): Promise<PublicReport[]>;               // non-hidden, non-expired, rounded coords
  listOutageEvents(): Promise<OutageEvent[]>;
  getAreaStats(): Promise<AreaStat[]>;
  createReport(input: NewReportInput): Promise<{ report: PublicReport; event: OutageEvent|null }>;
  countRecentReports(sessionId: string, sinceMs: number): Promise<number>;
  listAdminReports(): Promise<Report[]>;                      // includes hidden/flagged, exact coords
  setReportStatus(id: string, status: ReportStatus): Promise<void>;
  setReportHidden(id: string, hidden: boolean): Promise<void>;
  setReportFlagged(id: string, flagged: boolean): Promise<void>;
  setEventStatus(id: string, status: EventStatus): Promise<void>;
  getWhatsAppSession(phone: string): Promise<WhatsAppSession|null>;
  saveWhatsAppSession(s: WhatsAppSession): Promise<void>;
  clearWhatsAppSession(phone: string): Promise<void>;
  runMaintenance(): Promise<void>;                            // expiry pass
}
export function getProvider(): DataProvider; // SupabaseProvider iff PUBLIC_SUPABASE_URL && SUPABASE_SERVICE_ROLE_KEY, else singleton DemoProvider
```
Seed: ~28 reports across Pinewood (verified power_loss cluster, 4 reporters), Carmichael (monitoring, 2 reporters), Fox Hill streetlights, scattered singles, 1 appliance_damage linked to Pinewood event, 2 resolved historical clusters; timestamps relative to `Date.now()` so demo always looks live.

- [ ] Interface + demo impl + seed; tests: createReport clusters correctly, rate-count works, hidden reports excluded from public list; commit `feat: data provider abstraction with seeded demo mode`

### Task 5: Reports + clustering API routes

**Files:** Create `src/routes/api/reports/+server.ts` (GET list {reports, events, mode}, POST create), `src/lib/server/validate.ts` (+ test), `src/routes/api/clustering/run/+server.ts`. Session id via `lw_session` cookie (crypto.randomUUID, httpOnly).

Validation: issueType ∈ IssueTypes, island ∈ ISLANDS, area non-empty ≤ 80 chars, description ≤ 500, coords in BAHAMAS_BOUNDS or null. 429 when countRecentReports(session, 1h) ≥ 5. Returns `{ ok, report, event, clustered }` or `{ ok:false, error }` (400/429).

- [ ] Validation tests → impl → route wiring → commit `feat: report submission and listing API with rate limiting`

### Task 6: Public map page `/`

**Files:** Create `src/routes/+page.svelte`, `+page.server.ts` (load via provider), `src/lib/components/Map.svelte` (Leaflet, client-only), `src/lib/components/Legend.svelte`, `StatsStrip.svelte`, `DisclaimerBanner.svelte`, `DemoBadge.svelte`, `src/routes/+layout.svelte` (nav header with logo, footer with disclaimer).

Map behavior: centered Nassau, OSM tiles; verified events render as pulsing circle markers (CSS `@keyframes pulse` gold/navy by family) sized by uniqueReporterCount; monitoring events smaller, no pulse; unclustered public reports as small dots; popups show area, type label, status, relative time, report count; legend + filter chips (All / Power / Streetlights); stats strip (active clusters, reports 24h, areas affected); auto-refetch every 30s.

- [ ] Build, verify in dev server, commit `feat: public outage map with pulsing clusters`

### Task 7: Report form `/report`

**Files:** Create `src/routes/report/+page.svelte`, `src/lib/components/IssueTypePicker.svelte`. POSTs to `/api/reports`.

Flow: step chips — issue type (6 cards w/ icons) → island (default New Providence) → area (datalist of NP_AREAS + free text) → optional "use my location" (navigator.geolocation, rounded to 3 decimals client-side before send, with privacy note) → status still-out toggle → optional description + photo (photo stored as data URL in demo; size-capped 2MB) → submit → success screen showing cluster status ("2 more reports nearby verifies this outage") + WhatsApp share link (`https://wa.me/?text=...`). Appliance damage type shows extra note that claim helper arrives in Phase 2 and captures appliance type in description.

- [ ] Build, submit end-to-end in dev against demo provider, commit `feat: mobile-first web report form`

### Task 8: Dashboard `/dashboard`

**Files:** Create `src/routes/dashboard/+page.svelte`, `+page.server.ts`.

Content: most-affected areas table (from getAreaStats), active clusters list with status chips, recent reports feed (public data), counts by issue type (simple CSS bar chart — no chart lib, YAGNI).

- [ ] Build, verify, commit `feat: community dashboard with area trends`

### Task 9: Admin auth + moderation

**Files:** Create `src/routes/admin/+page.svelte`, `+page.server.ts` (form actions: login, resolve/hide/flag/unflag report, set event status), `src/lib/server/adminAuth.ts` (passcode from `env.ADMIN_PASSCODE ?? 'lightwatch-demo'`, signed cookie `lw_admin`).

UI: login card → tabs Queue (flagged first, then newest; exact coords shown; actions hide/flag/resolve) and Clusters (event list, status dropdown, resolve). Demo banner reminds that passcode auth is demo-grade; live mode uses Supabase Auth + admin_users.

- [ ] Build, verify actions mutate demo store, commit `feat: admin moderation dashboard`

### Task 10: WhatsApp webhook state machine (TDD)

**Files:** Create `src/lib/server/whatsapp/machine.ts`, Test `machine.test.ts`, `src/routes/api/whatsapp/webhook/+server.ts`.

**Produces (exact):**
```ts
export interface WaReply { text: string }
export async function handleInbound(provider: DataProvider, phone: string, text: string): Promise<WaReply>;
```
Steps: `idle → island → area → issue → still_out → note → done`. Menu numbers or text accepted; `cancel`/`restart` resets; completing flow calls `provider.createReport({source:'whatsapp', sessionId:'wa:'+phone,...})` and replies with confirmation + cluster hint. Webhook route: GET Meta hub.challenge verification (`WHATSAPP_VERIFY_TOKEN`), POST parses Cloud API payload → `handleInbound` → replies via Graph API when `WHATSAPP_TOKEN` set, else logs (demo). Rate limit 20 msgs/phone/hour.

Tests: full happy path produces a report with correct fields; invalid menu input re-prompts; cancel resets session; rate limiting.

- [ ] Failing tests → implement → pass → commit `feat: WhatsApp menu-driven reporting state machine and webhook`

### Task 11: SupabaseProvider + migrations + env

**Files:** Create `supabase/migrations/0001_init_schema.sql`, `0002_rls.sql`, `0003_clustering.sql` (copied from docs/foundation, logic unchanged), `src/lib/server/data/supabase.ts` implementing DataProvider (service-role client; createReport inserts then calls `assign_report_to_event` RPC; reads from `public_reports` view/`outage_events`), `.env.example` (all vars documented), README section "Going live".

- [ ] Copy migrations, implement provider, `npm run check` passes, commit `feat: Supabase provider and production migrations`

### Task 12: About/Privacy, README, polish, final QA

**Files:** Create `src/routes/about/+page.svelte`, `src/routes/privacy/+page.svelte`, rewrite root `README.md` (what/why, screenshots note, quick start, demo vs live, WhatsApp connection guide, GitHub publish instructions), `.gitignore` check.

QA checklist: `npm run check` clean; `npx vitest run` green; dev-server pass through all 6 pages; report→map→admin roundtrip; mobile viewport check.

- [ ] Build pages, README, run full QA, commit `docs: about, privacy, and production README`

---

## Self-review notes

- Spec coverage: map ✓ report ✓ dashboard ✓ admin ✓ whatsapp ✓ provider abstraction ✓ migrations ✓ branding ✓ legal ✓ tests ✓ rate limits ✓ privacy rounding ✓.
- Type names used consistently across tasks (verified against Task 2 definitions).
- Evidence upload folded into report form (data-URL demo / Storage live) rather than separate `/api/evidence` route — YAGNI for Phase 1 web flow; WhatsApp photo step stores note only in demo.
