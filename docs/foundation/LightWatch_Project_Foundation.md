# LightWatch.bs Project Foundation

**WhatsApp-first power outage, streetlight, appliance damage, and grid issue reporting for The Bahamas**

LightWatch.bs is a community-powered platform that helps Bahamians report and track power outages, broken streetlights, low-voltage issues, and outage-related appliance damage across New Providence and the Family Islands.

The platform is designed to work through both **WhatsApp** and the **web**, making it simple for residents to submit reports, view outage clusters, and stay informed without needing to download an app.

> LightWatch.bs is a community reporting and awareness platform. It is not affiliated with Bahamas Power and Light or any official utility provider.

---

# 1. README

## ✨ Key Features

- WhatsApp-first outage and streetlight reporting
- Public interactive map with real-time community reports
- Pulsing outage clusters activated by multiple nearby reports
- Report power outages, flickering power, low voltage, broken streetlights, and grid issues
- Basic appliance damage intake for residents affected by outages or surges
- Photo and evidence uploads for verification
- Realtime updates powered by Supabase
- Historical outage archive and area trends
- Mobile-first design for easy reporting
- Admin moderation dashboard for reviewing suspicious or duplicate reports
- Future AI agent support based on the Hermes-style workflow

---

## 🚀 Tech Stack

- **Frontend**: SvelteKit + TypeScript
- **Styling**: Tailwind CSS
- **Backend / Database**: Supabase PostgreSQL
- **Realtime**: Supabase Realtime
- **Auth**: Supabase Auth, anonymous reporting, and optional email login
- **Storage**: Supabase Storage for photo/evidence uploads
- **Maps**: Leaflet.js
- **WhatsApp Layer**: WhatsApp Business API or self-hosted WhatsApp adapter
- **AI Agent**: Hermes-style agent workflow for guided reporting and support
- **Deployment**: Vercel for frontend, Hostinger/Docker for self-hosted services if needed

---

## 📁 Project Structure

```bash
lightwatch/
├── src/
│   ├── lib/
│   │   ├── supabase/              # Supabase client and server helpers
│   │   ├── components/            # Reusable UI components
│   │   │   ├── Map/
│   │   │   ├── Reports/
│   │   │   ├── Dashboard/
│   │   │   └── WhatsApp/
│   │   ├── stores/                # Svelte stores for map state and reports
│   │   └── utils/                 # Geolocation, clustering, validation, etc.
│   ├── routes/
│   │   ├── +layout.svelte
│   │   ├── +page.svelte                   # Public map dashboard
│   │   ├── report/
│   │   │   └── +page.svelte               # Web report form
│   │   ├── dashboard/
│   │   │   └── +page.svelte               # Historical data and trends
│   │   ├── admin/
│   │   │   └── +page.svelte               # Moderation and management
│   │   └── api/
│   │       ├── reports/                   # Report APIs
│   │       ├── whatsapp/                  # WhatsApp webhook endpoints
│   │       └── clustering/                # Report grouping logic
│   └── app.html
├── static/
├── supabase/
│   └── migrations/                       # SQL migration files
├── .env.example
├── README.md
├── ROADMAP.md
└── ARCHITECTURE.md
```

---

## ⚡ Quick Start

### 1. Create the SvelteKit project

```bash
npx sv create lightwatch --template minimal --types ts --add tailwindcss
```

### 2. Install dependencies

```bash
cd lightwatch
npm install @supabase/supabase-js @supabase/ssr leaflet
npm install -D @types/leaflet
```

### 3. Set up Supabase

Create a Supabase project, then add your keys to a `.env` file:

```env
PUBLIC_SUPABASE_URL=your_supabase_project_url
PUBLIC_SUPABASE_ANON_KEY=your_supabase_anon_key
SUPABASE_SERVICE_ROLE_KEY=your_service_role_key
```

### 4. Run locally

```bash
npm run dev
```

---

## 🧭 MVP Direction

The first version of LightWatch.bs will focus on:

- WhatsApp-first reporting
- Public outage map
- Basic web reporting form
- Multi-report outage clustering
- Photo/evidence upload
- Admin moderation
- Mobile-first design

More advanced features like appliance damage claim packets, PDF generation, full outage analytics, and utility partnership dashboards will be added after the core reporting system is stable.

---

## ❤️ Built For The Bahamas

LightWatch.bs is built to help residents, businesses, and communities stay informed when power and streetlight issues affect daily life.

**Built by Nardo G — First Glance Bahamas**

---

# 2. Roadmap

## Phase 1 — MVP: WhatsApp-First Community Reporting

**Goal:** Launch a working public beta for New Providence that allows people to report outages and streetlight issues through WhatsApp and view verified community activity on a public map.

> **Scope discipline.** Phase 1 is intentionally narrow: WhatsApp reporting, public map, cluster verification, admin moderation, and basic appliance-damage *intake* (capture only — the claim packet generator is Phase 2). Everything else waits.
>
> **On report types:** all symptom types (`power_outage`, `flickering_power`, `low_voltage`, `broken_streetlight`, `grid_issue`, `appliance_damage`) can remain in Phase 1 without hurting verification, because clustering collapses the power-loss family via `issue_family` (see Architecture). The types no longer fragment the map. The only remaining reason to trim is UI/QA simplicity — a minor, optional call, not a structural one.

### Core Setup

- [ ] Create SvelteKit + TypeScript project
- [ ] Add Tailwind CSS
- [ ] Connect Supabase project
- [ ] Configure Supabase Auth, Realtime, and Storage
- [ ] Set up Vercel deployment
- [ ] Create environment variable structure

### Public Map

- [ ] Build Leaflet map centered on New Providence
- [ ] Display active reports on the map
- [ ] Group nearby reports into outage clusters
- [ ] Add pulsing cluster effect when multiple reports are submitted in the same area
- [ ] Blur or round exact user locations for privacy
- [ ] Add report status labels:
  - Reported
  - Multiple Reports
  - Possibly Restored
  - Resolved

### Reporting System

- [ ] Create web report form
- [ ] Support report types:
  - Power Outage
  - Flickering Power
  - Low Voltage
  - Broken Streetlight
  - Other Grid Issue
  - Appliance Damage
- [ ] Allow users to submit location manually or by device geolocation
- [ ] Allow optional photo upload
- [ ] Add basic duplicate detection by location and time
- [ ] Auto-expire reports after a set number of hours unless confirmed again

### WhatsApp Reporting

- [ ] Set up WhatsApp intake workflow
- [ ] Allow users to report outages by messaging LightWatch
- [ ] Collect island, area, issue type, status, and optional notes
- [ ] Allow photo/evidence uploads through WhatsApp
- [ ] Save WhatsApp reports to Supabase
- [ ] Send confirmation message after report submission
- [ ] Add WhatsApp share link for public reports

### Admin Moderation

- [ ] Create admin dashboard
- [ ] Review suspicious reports
- [ ] Merge duplicate reports
- [ ] Mark reports as resolved
- [ ] Hide false or abusive reports
- [ ] View recent reports by island and area

### Legal & Trust

- [ ] Add clear disclaimer that LightWatch.bs is not affiliated with BPL or any official utility provider
- [ ] Add privacy notice for location and photo uploads
- [ ] Add abuse prevention and rate limits
- [ ] Add official contact guidance for emergencies and utility support

---

## Phase 2 — Evidence, Analytics & Claim Helper

**Goal:** Make the platform more useful by helping residents document outage-related damage and giving the public better insight into outage patterns.

### Appliance Damage Claim Helper

- [ ] Create guided appliance damage intake form
- [ ] Collect damaged item details:
  - Appliance type
  - Brand
  - Model
  - Serial number
  - Estimated value
  - Repair cost
  - Incident date and time
  - Area affected
- [ ] Allow upload of photos, videos, receipts, repair estimates, and technician letters
- [ ] Generate claim packet summary
- [ ] Generate email draft the user can send to BPL or the relevant utility provider
- [ ] Add missing evidence checklist
- [ ] Add reminder not to discard damaged appliances before inspection
- [ ] Add claim deadline reminder feature

### Historical Data

- [ ] Build outage history archive
- [ ] Show reports by area and date
- [ ] Add filters by island, area, report type, and status
- [ ] Create simple trend charts
- [ ] Add “most affected areas” view

### Notifications

- [ ] Allow users to follow an area
- [ ] Send WhatsApp alerts when multiple reports are submitted nearby
- [ ] Send restoration confirmation requests
- [ ] Add optional email alerts
- [ ] Prepare push notification support for future PWA version

---

## Phase 3 — Growth, Partnerships & Public Insights

**Goal:** Expand LightWatch into a reliable public awareness tool with better data, community insights, and partnership potential.

### Public Insights

- [ ] Add constituency-level outage statistics
- [ ] Add island-level dashboard
- [ ] Add average outage duration estimates
- [ ] Add repeat-issue detection for areas with frequent reports
- [ ] Add public monthly community reliability report

### Partner Dashboard

- [ ] Create aggregated community insights dashboard
- [ ] Build exportable reports for public/private partners
- [ ] Create sponsorship opportunities for generators, solar companies, electricians, and insurance-related services
- [ ] Explore official utility partnership dashboard
- [ ] Add media embed widgets for outage maps and summaries

### Verification Improvements

- [ ] Add reputation score for trusted reporters
- [ ] Add community confirmation flow
- [ ] Add photo verification flags
- [ ] Add AI-assisted report categorization
- [ ] Add suspicious report detection

---

## Phase 4 — Expansion

**Goal:** Scale LightWatch across The Bahamas and prepare for broader Caribbean civic-tech use.

### Multi-Island Support

- [ ] Add full island selector
- [ ] Add community pages for each island
- [ ] Expand map views beyond New Providence
- [ ] Add island-specific moderators
- [ ] Add Family Island outage archive

### PWA / App Experience

- [ ] Convert web experience into a Progressive Web App
- [ ] Add home-screen install prompt
- [ ] Add offline reporting draft mode
- [ ] Sync reports when the user reconnects
- [ ] Add push notifications

### Future Integrations

- [ ] Explore integration with RoadWiz later
- [ ] Explore emergency preparedness alerts
- [ ] Explore storm/hurricane-related outage mode
- [ ] Explore business outage impact reporting
- [ ] Explore regional Caribbean version

---

## Long-Term Vision

LightWatch.bs should become a trusted, community-powered infrastructure awareness platform for The Bahamas.

The first version should stay simple:

> Report the issue. Confirm the area. Show the cluster. Help the community stay informed.

Once people use it consistently, the platform can grow into damage claim support, public analytics, alerts, and official partnerships.

---

# 3. Architecture

## Overview

LightWatch.bs is a WhatsApp-first and web-supported community reporting platform for power outages, streetlight issues, low-voltage problems, and outage-related appliance damage in The Bahamas.

The system uses Supabase for database, storage, authentication, and realtime updates. SvelteKit powers the public web app, dashboard, admin area, and API routes. WhatsApp acts as the primary reporting channel for most users, while the public website displays the map and community activity.

---

## Core Architecture

### Frontend

- SvelteKit
- TypeScript
- Tailwind CSS
- Leaflet.js for maps
- Mobile-first layout
- Public map dashboard
- Web report form
- Admin moderation area

### Backend

- Supabase PostgreSQL
- Supabase Realtime
- Supabase Auth
- Supabase Storage
- Supabase Edge Functions
- SvelteKit API routes

### WhatsApp Layer

The WhatsApp reporting layer can be built using either:

- WhatsApp Business API
- A self-hosted WhatsApp adapter
- Hermes-style agent integration

The WhatsApp layer receives incoming user messages, guides the reporting flow, collects location/evidence, and sends structured data to Supabase.

### AI Agent Layer

The Hermes-style agent can support:

- Guided report collection
- Appliance damage intake
- Area lookup
- Report status replies
- Evidence checklist generation
- Claim packet assistance
- Admin summaries

The AI agent should not make legal claims, guarantee compensation, or present itself as BPL or an official utility representative.

**Agent safety (because it takes input from anonymous strangers and can write to the database):**

- **Start menu-driven, not LLM-driven.** The Phase 1 WhatsApp flow is a structured state machine (the `whatsapp_sessions` table). It does not call an LLM on every message, which keeps cost predictable and abuse cheap to absorb. Only layer the LLM agent on top once the structured flow is proven.
- **Scope the agent's database permissions to insert-only.** When the LLM agent is added, it should be able to create a report/claim draft and nothing else — no read access to other users' data, no update/delete, no path to keys. A prompt-injection attempt from a troll should be able to do nothing worse than file a report you'd moderate anyway.
- **Put a cheap triage classifier ahead of the expensive agent.** A low-cost model (or simple rules) decides "is this a real report or garbage" before you spend real tokens on a full agent turn. This caps the cost of spam and trolling.
- **Rate-limit per phone number / session** at the webhook, before any model call.
- **Never expose the service role key to the WhatsApp adapter or client** — all privileged writes go through server-side API routes.

---

## Main Data Flow

### 1. User Submits Report

A user reports an issue through either:

- WhatsApp
- Web report form
- Future PWA interface

The report includes:

- Issue type
- Island
- Area
- Approximate location
- Current status
- Description
- Optional photo or evidence
- Reporter contact/session ID

### 2. Report Is Saved

The report is saved to the `reports` table in Supabase.

Uploads are saved to Supabase Storage and linked to the report.

### 3. Realtime Map Updates

Supabase Realtime pushes new report data to connected map users.

The public map updates without requiring a page refresh.

### 4. Cluster Logic Runs

A background function checks nearby reports based on:

- Distance (geographic proximity)
- Time window (reports within the same rolling window)
- **Issue family** (`power_loss` reports cluster together; `streetlight` clusters separately — never cluster by exact `issue_type`, or one street problem fragments into several weak signals)
- Status
- **Number of *unique* reporters** (distinct people, not raw submission count)

If enough unique reporters match within the same family, area, and time window, the system creates or updates an `outage_event`, and stamps the contributing reports with its `outage_event_id`.

`appliance_damage` reports are never clustered as outages. Instead, when a damage report comes in, the system looks for an overlapping `power_loss` event in the same area and time window and links it — so the eventual claim packet can cite a corroborated, multi-reporter outage as proof the event actually happened.

### 5. Public Map Displays Cluster

The public map displays:

- Single unverified reports
- Verified outage clusters
- Streetlight issue markers
- Resolved or expired reports
- Area-level summaries

Exact residential locations should be blurred, rounded, or grouped for privacy.

### 6. Admin Can Review

Admins can:

- View incoming reports
- Merge duplicates
- Resolve reports
- Remove false reports
- Review photos/evidence
- Flag suspicious users or submissions

---

## Key Supabase Tables

### `reports`

Stores individual community reports.

> **Migration order:** create `outage_events` *before* `reports`, since `reports.outage_event_id` references it. There's no circular dependency — `outage_events` doesn't FK back to `reports` (it only holds counts and centroid) — so a straight `outage_events` → `reports` → `appliance_damage_claims` creation order works.

Suggested fields:

```sql
id uuid primary key default gen_random_uuid(),
reporter_id uuid null,
session_id text null,
source text not null,
issue_type text not null,
issue_family text not null,          -- clustering groups by family, not exact issue_type
outage_event_id uuid references outage_events(id) on delete set null,  -- links report to its verified cluster; null until clustered
island text not null,
area text not null,
latitude numeric,
longitude numeric,
location_precision text default 'approximate',
description text,
status text default 'reported',
photo_urls text[],
evidence_urls text[],
created_at timestamptz default now(),
updated_at timestamptz default now(),
expires_at timestamptz,
is_flagged boolean default false,
is_hidden boolean default false
```

Suggested `issue_type` values (the specific symptom the user reports):

- `power_outage`
- `flickering_power`
- `low_voltage`
- `broken_streetlight`
- `grid_issue`
- `appliance_damage`

Suggested `issue_family` values (what clustering actually groups on):

- `power_loss` — collapses `power_outage`, `flickering_power`, `low_voltage`, and `grid_issue` into one signal so a single street problem doesn't fragment into three weak clusters
- `streetlight` — kept separate; it's a genuinely different fault type
- `appliance_damage` — never clustered as an "outage"; it's an individual claim that *links to* a `power_loss` event via `outage_event_id`

> **Why this matters:** the multi-report verification mechanic only works if related reports reinforce each other. If three people report "outage" and two report "flickering" on the same block, clustering by exact `issue_type` gives you two weak signals instead of one strong "power problem in this area" cluster. Grouping by `issue_family` fixes that while still preserving the specific symptom in `issue_type` for detail views.

Suggested `source` values:

- `web`
- `whatsapp`
- `admin`
- `api`

---

### `outage_events`

Stores grouped or verified outage clusters.

Suggested fields:

```sql
id uuid primary key default gen_random_uuid(),
island text not null,
area text not null,
center_latitude numeric,
center_longitude numeric,
issue_family text not null,          -- 'power_loss' or 'streetlight'; clusters form per family
dominant_issue_type text,            -- most-reported specific type, for display ("mostly full outages")
status text default 'active',
report_count integer default 0,
unique_reporter_count integer default 0,  -- verification is driven by DISTINCT reporters, not raw report count
first_reported_at timestamptz,
last_reported_at timestamptz,
resolved_at timestamptz,
created_at timestamptz default now(),
updated_at timestamptz default now()
```

> **Note on verification:** trust the `unique_reporter_count`, not `report_count`. One person hitting submit ten times is not ten reports — the "verified cluster" threshold should count distinct `reporter_id` / `session_id` / phone numbers so a single actor can't manufacture a fake outage.

Suggested `status` values:

- `active`
- `monitoring`
- `possibly_restored`
- `resolved`
- `expired`

---

### `report_evidence`

Stores photos, videos, receipts, repair estimates, and supporting documents.

Suggested fields:

```sql
id uuid primary key default gen_random_uuid(),
report_id uuid references reports(id) on delete cascade,
file_url text not null,
file_type text,
evidence_type text,
uploaded_at timestamptz default now()
```

Suggested `evidence_type` values:

- `photo`
- `video`
- `receipt`
- `repair_estimate`
- `technician_letter`
- `claim_document`
- `other`

---

### `appliance_damage_claims`

Stores structured appliance damage information.

Suggested fields:

```sql
id uuid primary key default gen_random_uuid(),
report_id uuid references reports(id) on delete cascade,
outage_event_id uuid references outage_events(id) on delete set null,  -- corroborating outage cluster cited as proof-of-event for this claim
claimant_name text,
contact_phone text,
contact_email text,
utility_account_number text,
meter_number text,
incident_date timestamptz,
appliance_type text,
brand text,
model text,
serial_number text,
estimated_value numeric,
repair_cost numeric,
replacement_cost numeric,
bpl_reference_number text,
has_repair_estimate boolean default false,
has_receipt boolean default false,
has_photos boolean default false,
claim_packet_generated boolean default false,
created_at timestamptz default now(),
updated_at timestamptz default now()
```

---

### `area_stats`

Stores aggregated area-level statistics.

Suggested fields:

```sql
id uuid primary key default gen_random_uuid(),
island text not null,
area text not null,
total_reports integer default 0,
active_reports integer default 0,
resolved_reports integer default 0,
appliance_damage_reports integer default 0,
last_reported_at timestamptz,
updated_at timestamptz default now()
```

---

### `whatsapp_sessions`

Stores temporary WhatsApp conversation state.

Suggested fields:

```sql
id uuid primary key default gen_random_uuid(),
phone_number text not null,
current_step text,
draft_report jsonb,
last_message_at timestamptz default now(),
created_at timestamptz default now(),
updated_at timestamptz default now()
```

This table helps the agent remember where a user is in the reporting flow.

---

### `admin_users`

Stores platform admins and moderators.

Suggested fields:

```sql
id uuid primary key default gen_random_uuid(),
user_id uuid not null,
role text default 'moderator',
created_at timestamptz default now()
```

Suggested `role` values:

- `owner`
- `admin`
- `moderator`
- `viewer`

---

## Privacy & Safety Rules

LightWatch should protect users by default.

### Location Privacy

- Do not publicly show exact home coordinates
- Round or blur residential locations
- Show clusters instead of exact pins when possible
- Exact coordinates may be stored privately for verification but should not appear publicly

### Appliance Damage Claims

The damage claim helper should:

- Collect evidence
- Generate a user-controlled claim packet
- Provide a checklist
- Prepare an email draft
- Avoid guaranteeing compensation
- Avoid automatically submitting claims in the first version

### Platform Disclaimer

LightWatch should clearly state:

> LightWatch.bs is a community reporting platform and is not affiliated with Bahamas Power and Light or any official utility provider. Reports shown on the platform are community-submitted and may require verification.

---

## Security

### Supabase Security

- Enable Row Level Security on all public tables
- Allow anonymous report creation with limits
- Prevent anonymous users from editing or deleting reports
- Restrict admin actions to verified admin users
- Store service role key only on server-side routes
- Never expose private Supabase keys to the client

### Abuse Prevention

- Rate limit report submissions
- Limit repeated submissions from the same phone/session
- Detect duplicate reports in the same area
- Flag suspicious reports automatically
- Require moderation for certain high-impact reports
- Hide reports with abusive language or fake content

---

## Recommended API Routes

```bash
src/routes/api/
├── reports/
│   ├── +server.ts                 # Create/list reports
│   └── [id]/+server.ts            # Read/update a report
├── whatsapp/
│   ├── webhook/+server.ts         # Incoming WhatsApp messages
│   └── send/+server.ts            # Outgoing WhatsApp replies
├── clustering/
│   └── run/+server.ts             # Trigger cluster logic
├── evidence/
│   └── upload/+server.ts          # Upload and attach evidence
└── claims/
    └── generate/+server.ts        # Generate appliance damage packet
```

---

## Suggested WhatsApp Reporting Flow

### Outage Report

```text
User: Power out

Agent: Thanks for reporting. Which island are you on?

User: New Providence

Agent: What area are you reporting from? You can type the area or send your location.

User: Pinewood

Agent: What issue are you reporting?
1. Power Outage
2. Flickering Power
3. Low Voltage
4. Broken Streetlight
5. Appliance Damage
6. Other Grid Issue

User: Power Outage

Agent: Is the power still off?
1. Yes
2. Restored
3. Not sure

User: Yes

Agent: Do you want to add a photo or note? You can also skip this.

User: Skip

Agent: Thanks. Your report has been added to LightWatch.bs. If more people report nearby, your area may show as a verified outage cluster.
```

---

## Suggested Appliance Damage Flow

```text
User: My fridge got damaged after the outage

Agent: I’m sorry that happened. I can help you document the damage and prepare a claim packet. LightWatch is not BPL and cannot guarantee claim approval.

Agent: What appliance was damaged?

User: Refrigerator

Agent: When did the outage or power surge happen?

User: Last night around 10 PM

Agent: What area did this happen in?

User: Carmichael

Agent: Do you have photos, a receipt, or a repair estimate? You can upload them here.

User uploads photo

Agent: Got it. I saved the photo. Do you want to continue adding evidence or generate a claim checklist?
```

---

## Long-Term Architecture Vision

LightWatch should eventually support:

- WhatsApp-first reporting
- Public web dashboard
- Admin moderation
- Claim packet generation
- Realtime outage clustering
- Historical area analytics
- Public insights reports
- Future utility/partner dashboard
- PWA/mobile app experience

The first version should stay focused and practical:

> Make it easy for people to report what is happening, confirm when multiple people are affected, and help the community stay informed.

---

# 4. Final Project Positioning

## One-Line Description

**LightWatch.bs is a WhatsApp-first community outage and streetlight reporting platform for The Bahamas.**

## Public Positioning

LightWatch.bs helps residents report outages, streetlight issues, low-voltage problems, and outage-related appliance damage through WhatsApp and the web. Reports are displayed on a public community map, with clusters activated when multiple people report issues in the same area.

## Internal Build Strategy

Start simple:

1. WhatsApp reporting
2. Public map
3. Supabase reports database
4. Cluster verification
5. Admin moderation
6. Basic appliance damage intake

Then expand into:

1. Claim packet generator
2. Historical outage analytics
3. Community insights
4. Partner dashboards
5. PWA/mobile app
6. Multi-island rollout

---

## Strategic Positioning

Two features in the roadmap pull in different directions and require a deliberate stance rather than two independent checkboxes:

- The **appliance damage claim helper** (Phase 2) helps residents file claims that involve BPL.
- The **utility partnership / partner dashboard** (Phase 3) offers insights to BPL.

Doing both at full aggression is contradictory — it is awkward to sell BPL your data while running a tool positioned as fighting them. Three lanes were considered:

1. **Public-accountability lane (adversarial-leaning):** lead hard with the claim helper and "people's outage watchdog" branding. Strongest civic-capital play, but burns the option to ever partner with BPL.
2. **Neutral-infrastructure lane:** position as independent community awareness and record-keeping; frame the claim helper as *helping people use BPL's own published claims process correctly*. Preserves partnership optionality and minimizes early legal friction.
3. **Collaborative lane:** de-emphasize the claim helper and pitch BPL/government early. Fastest to a contract, weakest public-trust story.

### Committed default: Neutral-Infrastructure — with teeth

LightWatch commits to the **neutral-infrastructure lane**, but deliberately not the toothless version of it. Public accountability is the platform's defensible edge, consistent with the accountability-first design of the wider First Glance civic portfolio. The lane is executed as follows:

- **Tone stays independent and non-hostile.** LightWatch is not "anti-BPL." It is a community record.
- **The claim helper is framed as process-assistance, not attack.** BPL has publicly urged customers to file damage claims; LightWatch helps residents assemble a complete, correctly-documented claim that follows that existing process. It organizes evidence — it does not editorialize about fault.
- **The accountability comes from facts, not commentary.** The monthly public reliability report ("how the grid actually performed, by the numbers, by area") is where neutrality and accountability meet: LightWatch publishes verified data and lets the data speak. No editorial framing required.
- **Partnership optionality is preserved.** Because the posture is factual and non-hostile, a future BPL/government data or dashboard conversation remains on the table rather than being pre-emptively poisoned.

If this stance ever needs to shift toward Lane 1 or Lane 3, that is a deliberate future decision — but neutral-with-teeth is the operating default from Phase 1 onward.
---

# 5. Change Log

**Revision 2**

- Added `outage_event_id` to `reports` and `appliance_damage_claims`, linking individual reports and damage claims to their corroborated outage cluster (proof-of-event for the claim helper).
- Introduced `issue_family` on `reports` and `outage_events`; clustering now groups the power-loss family (`power_outage`, `flickering_power`, `low_voltage`, `grid_issue`) as one signal while keeping `streetlight` separate.
- Added `unique_reporter_count` to `outage_events`; verification thresholds count distinct reporters rather than raw submissions.
- Added agent-safety guardrails to the AI Agent Layer (menu-driven first, insert-only database scope, triage classifier ahead of the LLM, per-number rate limiting).
- Committed the platform to the Neutral-Infrastructure ("with teeth") positioning and documented the rationale.
- Added a Phase 1 scope-discipline note.
