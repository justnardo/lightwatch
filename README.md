<p align="center">
  <img src="static/logo.png" alt="LightWatch242" width="120" />
</p>

<h1 align="center">LightWatch242</h1>

<p align="center">
  <b>WhatsApp-first community power outage & streetlight reporting for The Bahamas</b><br/>
  Report it. Confirm it. Stay informed.
</p>

<p align="center">
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-green.svg" alt="License: MIT" /></a>
  <a href="#contributing"><img src="https://img.shields.io/badge/PRs-welcome-brightgreen.svg" alt="PRs welcome" /></a>
</p>

---

**LightWatch242 is a free and open source project** (MIT licensed — see [License](#license)). It
lets Bahamians report power outages, flickering power, low voltage, broken streetlights, grid
issues, and outage-related appliance damage — via **WhatsApp** or the **web** — and see it all on a
live public map. When **3 or more different people** report the same kind of issue in the same
area, it becomes a pulsing **verified outage cluster**.

Because it's open source, anyone can inspect how it works, self-host it, adapt it for another
island or community, or contribute improvements back. See [Contributing](#contributing).

> LightWatch242 is a community reporting platform and is **not affiliated with Bahamas Power and
> Light** or any official utility provider.

## Features (Phase 1 MVP)

- 🗺️ **Live public map** — pulsing verified clusters, approximate single-report pins, live stats,
  power/streetlight filters, 30-second auto-refresh
- ⚡ **Web report form** — 6 issue types, optional device location (rounded on-device to ~110 m for
  privacy), photo upload, WhatsApp share link after submitting
- 💬 **WhatsApp reporting** — menu-driven state machine (island → area → issue → status → note),
  ready to plug into the WhatsApp Cloud API; fully testable locally without any Meta account
- 🧮 **Cluster verification engine** — groups related symptoms by *issue family*, counts **distinct
  reporters** (spam-proof), auto-expires stale reports and quiet clusters
- 📊 **Community dashboard** — most-affected areas, reports by type, open clusters, recent activity
- 🛡️ **Admin moderation** — review queue (flagged first), hide/flag/resolve, cluster management
- 🔒 **Privacy by default** — exact coordinates never leave the server; public surfaces are rounded
  and de-identified

## Quick start (zero config)

```bash
git clone https://github.com/justnardo/lightwatch.git
cd lightwatch
npm install
npm run dev
```

That's it. With no environment variables, LightWatch runs in **demo mode** — a fully working
in-memory backend seeded with realistic New Providence data. Submit reports, watch clusters verify,
moderate at `/admin` (passcode `lightwatch-demo`).

```bash
npm test          # unit tests (clustering, providers, validation, WhatsApp flow)
npm run check     # type checking
npm run build     # production build (Vercel adapter)
```

## Going live

**Full step-by-step launch guide: [`docs/LAUNCH.md`](docs/LAUNCH.md)** — Supabase
setup, migrations, cron jobs, Vercel deploy, domain, WhatsApp, and a pre-flight
checklist. Quick version below.

### With Supabase

1. Create a project at [supabase.com](https://supabase.com).
2. Apply the migrations in order (SQL editor or `supabase db push`):
   `supabase/migrations/0001_init_schema.sql` → `0002_rls.sql` → `0003_clustering.sql`
3. Copy `.env.example` to `.env` and fill in `PUBLIC_SUPABASE_URL`, `PUBLIC_SUPABASE_ANON_KEY`, and
   `SUPABASE_SERVICE_ROLE_KEY`.
4. Restart. The app detects the keys and switches from demo to live automatically — no code
   changes.
5. After first deploy: seed one `admin_users` row and schedule
   `select cron.schedule('expire','*/15 * * * *', $$ select expire_stale_reports() $$);`
   (see `supabase/migrations/README.md`).

Set a strong `ADMIN_PASSCODE` in production. (Passcode auth is a Phase 1 stop-gap; Supabase Auth +
`admin_users` is the planned production path.)

## Connecting WhatsApp

The webhook at `/api/whatsapp/webhook` speaks the WhatsApp Cloud API format:

1. Create a Meta app with the WhatsApp product at
   [developers.facebook.com](https://developers.facebook.com).
2. Point the webhook to `https://<your-domain>/api/whatsapp/webhook` and subscribe to `messages`,
   using the verify token you set as `WHATSAPP_VERIFY_TOKEN`.
3. Set `WHATSAPP_TOKEN` (permanent access token) and `WHATSAPP_PHONE_NUMBER_ID` in `.env`.

Without these variables, inbound messages still drive the full conversation and replies are logged
to the server console — so you can develop and test the entire flow offline.

## Architecture

```text
                         ┌──────────────────────────────┐
  WhatsApp Cloud API ──► │  /api/whatsapp/webhook       │
                         │  (menu-driven state machine) │
                         └───────────┬──────────────────┘
  Web report form ─────► /api/reports (validate + rate-limit)
                                     │
                             DataProvider interface
                             ┌───────┴────────┐
                        DemoProvider    SupabaseProvider
                        (in-memory,     (service role, RLS,
                         TS clustering)  SQL clustering RPCs)
                                     │
              Public map / dashboard read rounded, de-identified data
```

- **Every write goes through the server.** Clients never hold privileged keys; validation,
  de-duplication, and rate limiting live in one place.
- **Clustering groups by issue *family*** (`power_loss` collapses outage/flickering/low-voltage/grid
  into one signal; streetlights cluster separately) and **verifies by distinct reporters** — one
  person submitting ten times is still one reporter.
- **Appliance damage never forms clusters** — it links to an overlapping verified power-loss event,
  giving future claims corroborated proof-of-event.
- The TypeScript clustering engine mirrors the SQL functions 1:1, so demo behaves like production.

Full background: [`docs/foundation/LightWatch_Project_Foundation.md`](docs/foundation/LightWatch_Project_Foundation.md)

## Tech stack

SvelteKit 2 · Svelte 5 · TypeScript · Tailwind CSS 4 · Leaflet · Supabase (Postgres + RLS) ·
Vitest · Vercel adapter

## Contributing

LightWatch242 is open source and **contributions are welcome** — bug fixes, new features, docs,
tests, accessibility, and localization all help. This is a community project built for The Bahamas,
and it gets better with every contributor.

1. **Fork the repo** and create a branch: `git checkout -b my-feature`
2. **Make your changes.** The zero-config demo mode (`npm install && npm run dev`) means you can
   build and test everything locally — no Supabase or Meta account needed.
3. **Run the checks before opening a PR:** `npm test`, `npm run check`, and `npm run build` should
   all pass (CI enforces them).
4. **Open a pull request** describing what changed and why.

Found a bug or have an idea?
[Open an issue](https://github.com/justnardo/lightwatch/issues/new) — good first contributions and
questions are very welcome.

## Roadmap

Phase 2+: appliance damage claim-packet generator, area follow + WhatsApp alerts, historical
analytics, reporter reputation, PWA, multi-island moderators. See the
[foundation document](docs/foundation/LightWatch_Project_Foundation.md) for the full roadmap — and
feel free to pick up anything on it.

**Scale hardening (done):** the public read endpoint is edge-cached and cluster
attachment is O(1) with an off-hot-path reconciler — see
[`supabase/migrations/README.md`](supabase/migrations/README.md#load-behaviour-mass-event-readiness).
**Deferred until real national scale:** move rate-limit counters to a shared
store (they're per-serverless-instance today), and throttle Supabase Realtime
broadcasts if live cluster streaming is enabled.

## License

LightWatch242 is open source software released under the [MIT License](LICENSE). You are free to
use, copy, modify, merge, publish, distribute, sublicense, and/or self-host it — including adapting
it for other islands, utilities, and communities.

---

**Built by First Glance Bahamas** ❤️ Built for The Bahamas. Open source, forever.
<p align="center">
  <img src="static/logo.png" alt="LightWatch242" width="120" />
</p>

<h1 align="center">LightWatch242</h1>

<p align="center">
  <b>WhatsApp-first community power outage & streetlight reporting for The Bahamas</b><br/>
  Report it. Confirm it. Stay informed.
</p>

---

LightWatch242 lets Bahamians report power outages, flickering power, low voltage, broken
streetlights, grid issues, and outage-related appliance damage — via **WhatsApp** or the **web** —
and see it all on a live public map. When **3 or more different people** report the same kind of
issue in the same area, it becomes a pulsing **verified outage cluster**.

> LightWatch242 is a community reporting platform and is **not affiliated with Bahamas Power and
> Light** or any official utility provider.

## Features (Phase 1 MVP)

- 🗺️ **Live public map** — pulsing verified clusters, approximate single-report pins, live stats,
  power/streetlight filters, 30-second auto-refresh
- ⚡ **Web report form** — 6 issue types, optional device location (rounded on-device to ~110 m for
  privacy), photo upload, WhatsApp share link after submitting
- 💬 **WhatsApp reporting** — menu-driven state machine (island → area → issue → status → note),
  ready to plug into the WhatsApp Cloud API; fully testable locally without any Meta account
- 🧮 **Cluster verification engine** — groups related symptoms by *issue family*, counts **distinct
  reporters** (spam-proof), auto-expires stale reports and quiet clusters
- 📊 **Community dashboard** — most-affected areas, reports by type, open clusters, recent activity
- 🛡️ **Admin moderation** — review queue (flagged first), hide/flag/resolve, cluster management
- 🔒 **Privacy by default** — exact coordinates never leave the server; public surfaces are rounded
  and de-identified

## Quick start (zero config)

```bash
npm install
npm run dev
```

That's it. With no environment variables, LightWatch runs in **demo mode** — a fully working
in-memory backend seeded with realistic New Providence data. Submit reports, watch clusters verify,
moderate at `/admin` (passcode `lightwatch-demo`).

```bash
npm test          # unit tests (clustering, providers, validation, WhatsApp flow)
npm run check     # type checking
npm run build     # production build (Vercel adapter)
```

## Going live

**Full step-by-step launch guide: [`docs/LAUNCH.md`](docs/LAUNCH.md)** — Supabase
setup, migrations, cron jobs, Vercel deploy, domain, WhatsApp, and a pre-flight
checklist. Quick version below.

### With Supabase

1. Create a project at [supabase.com](https://supabase.com).
2. Apply the migrations in order (SQL editor or `supabase db push`):
   `supabase/migrations/0001_init_schema.sql` → `0002_rls.sql` → `0003_clustering.sql`
3. Copy `.env.example` to `.env` and fill in `PUBLIC_SUPABASE_URL`, `PUBLIC_SUPABASE_ANON_KEY`, and
   `SUPABASE_SERVICE_ROLE_KEY`.
4. Restart. The app detects the keys and switches from demo to live automatically — no code
   changes.
5. After first deploy: seed one `admin_users` row and schedule
   `select cron.schedule('expire','*/15 * * * *', $$ select expire_stale_reports() $$);`
   (see `supabase/migrations/README.md`).

Set a strong `ADMIN_PASSCODE` in production. (Passcode auth is a Phase 1 stop-gap; Supabase Auth +
`admin_users` is the planned production path.)

## Connecting WhatsApp

The webhook at `/api/whatsapp/webhook` speaks the WhatsApp Cloud API format:

1. Create a Meta app with the WhatsApp product at
   [developers.facebook.com](https://developers.facebook.com).
2. Point the webhook to `https://<your-domain>/api/whatsapp/webhook` and subscribe to `messages`,
   using the verify token you set as `WHATSAPP_VERIFY_TOKEN`.
3. Set `WHATSAPP_TOKEN` (permanent access token) and `WHATSAPP_PHONE_NUMBER_ID` in `.env`.

Without these variables, inbound messages still drive the full conversation and replies are logged
to the server console — so you can develop and test the entire flow offline.

## Architecture

```text
                         ┌──────────────────────────────┐
  WhatsApp Cloud API ──► │  /api/whatsapp/webhook       │
                         │  (menu-driven state machine) │
                         └───────────┬──────────────────┘
  Web report form ─────► /api/reports (validate + rate-limit)
                                     │
                             DataProvider interface
                             ┌───────┴────────┐
                        DemoProvider    SupabaseProvider
                        (in-memory,     (service role, RLS,
                         TS clustering)  SQL clustering RPCs)
                                     │
              Public map / dashboard read rounded, de-identified data
```

- **Every write goes through the server.** Clients never hold privileged keys; validation,
  de-duplication, and rate limiting live in one place.
- **Clustering groups by issue *family*** (`power_loss` collapses outage/flickering/low-voltage/grid
  into one signal; streetlights cluster separately) and **verifies by distinct reporters** — one
  person submitting ten times is still one reporter.
- **Appliance damage never forms clusters** — it links to an overlapping verified power-loss event,
  giving future claims corroborated proof-of-event.
- The TypeScript clustering engine mirrors the SQL functions 1:1, so demo behaves like production.

Full background: [`docs/foundation/LightWatch_Project_Foundation.md`](docs/foundation/LightWatch_Project_Foundation.md)

## Tech stack

SvelteKit 2 · Svelte 5 · TypeScript · Tailwind CSS 4 · Leaflet · Supabase (Postgres + RLS) ·
Vitest · Vercel adapter

## Publishing to GitHub

The repo is ready to push:

```bash
# with GitHub CLI (recommended)
gh repo create lightwatch --private --source . --push

# or manually: create an empty repo on github.com, then
git remote add origin https://github.com/<you>/lightwatch.git
git push -u origin main
```

## Roadmap

Phase 2+: appliance damage claim-packet generator, area follow + WhatsApp alerts, historical
analytics, reporter reputation, PWA, multi-island moderators. See the
[foundation document](docs/foundation/LightWatch_Project_Foundation.md) for the full roadmap.

**Scale hardening (done):** the public read endpoint is edge-cached and cluster
attachment is O(1) with an off-hot-path reconciler — see
[`supabase/migrations/README.md`](supabase/migrations/README.md#load-behaviour-mass-event-readiness).
**Deferred until real national scale:** move rate-limit counters to a shared
store (they're per-serverless-instance today), and throttle Supabase Realtime
broadcasts if live cluster streaming is enabled.

---

**Built by First Glance Bahamas** ❤️ Built for The Bahamas.
