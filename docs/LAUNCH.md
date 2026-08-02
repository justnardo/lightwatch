# LightWatch242 — Launch Runbook

The step-by-step guide to take LightWatch242 from demo mode to a public,
web-first launch. Plan: **launch the web app now, add WhatsApp when Meta
approval clears** (the webhook is already built — Step 6).

Work top to bottom. Each step says who does it and how to verify it worked.

---

## 0. Before you start — what you'll need accounts for

| Service | Purpose | Lead time |
|---|---|---|
| [Supabase](https://supabase.com) | Database, storage, auth | minutes |
| [Vercel](https://vercel.com) | Hosting the web app | minutes |
| Domain registrar | `lightwatch242.com` (or similar) | minutes–hours |
| [Sentry](https://sentry.io) *(optional)* | Error alerts | minutes |
| [Meta / WhatsApp Business](https://developers.facebook.com) | WhatsApp reporting | **days–weeks** (start early) |

> Start the **WhatsApp Business verification now**, in parallel — it's the long
> pole and it does not block the web launch.

---

## 1. Create the Supabase project

1. Create a new project at supabase.com. Choose a region close to The Bahamas
   (US East). Save the database password.
2. In **Project Settings → API**, copy these three values — you'll need them in
   Step 3:
   - Project URL → `PUBLIC_SUPABASE_URL`
   - `anon` public key → `PUBLIC_SUPABASE_ANON_KEY`
   - `service_role` key → `SUPABASE_SERVICE_ROLE_KEY` *(secret — never commit)*

## 2. Apply the database migrations (in order)

In the Supabase dashboard → **SQL Editor**, run each file from
`supabase/migrations/` **in numeric order**:

1. `0001_init_schema.sql`
2. `0002_rls.sql`
3. `0003_clustering.sql`
4. `0004_contact.sql`
5. `0005_notices.sql`
6. `0006_area_alerts.sql`
7. `0007_fix_event_expiry.sql`
8. `0008_moderator_cluster_tools.sql`
9. `0009_history_stats.sql`
10. `0010_push_subscriptions.sql`
11. `0011_prelaunch_hardening.sql`
12. `0012_restore_aware_reporter_probe.sql`
13. `0013_idempotent_report_submit.sql`

> Don't stop at `0009`. Skipping `0011`–`0013` leaves a database that *looks*
> fine and miscounts quietly: verification would count appliance-damage and
> restoration rows as outage testimony, a reporter's second outage inside one
> window wouldn't increment the reporter count, and a retried submission after
> a lost response would create a phantom second reporter. `ls
> supabase/migrations/*.sql` is the authoritative list — prefer it to this one
> if the two ever disagree.

Then schedule the two background jobs (SQL Editor):

```sql
select cron.schedule('expire',   '*/15 * * * *', $$ select expire_stale_reports()   $$);
select cron.schedule('recompute','*   * * * *', $$ select recompute_recent_events() $$);
```

> If `cron.schedule` errors, enable the **pg_cron** extension first under
> Database → Extensions, then re-run.

A third schedule runs on Vercel, not in Postgres: `vercel.json` hits
`/api/clustering/run` once a day to expire stale clusters and drain the alert
outbox. It's a backstop — the same maintenance pass runs on every public
`GET /api/reports`, so with any traffic at all the site self-heals without it.
Protect it with `CRON_SECRET` (Step 4).

**Verify:** Table Editor shows `reports`, `outage_events`, `contact_messages`,
`notices`, etc., all empty. Run
`select jobname, schedule from cron.job;` — both jobs should be listed.

## 3. Seed the first admin

You need one row in `admin_users` so you can log in with real auth later. For
now the passcode admin (Step 4) is what you'll use day-to-day. To seed an admin
user for the future Supabase-Auth path:

1. Create your login under **Authentication → Users → Add user**.
2. Copy that user's UUID, then in SQL Editor:

```sql
insert into admin_users (user_id, role) values ('<your-user-uuid>', 'owner');
```

## 4. Deploy to Vercel

1. In Vercel, **Add New → Project**, import the `justnardo/lightwatch` repo.
2. Framework preset: **SvelteKit** (auto-detected).
3. Add **Environment Variables** (from Steps 1 & below):

   **Required — the app won't work correctly without these:**

   | Variable | Value |
   |---|---|
   | `PUBLIC_SUPABASE_URL` | from Step 1 |
   | `SUPABASE_SERVICE_ROLE_KEY` | from Step 1 (secret) |
   | `ADMIN_PASSCODE` | **a strong passcode you choose** (required — see note) |
   | `ADMIN_COOKIE_SECRET` | a long random string |

   **Recommended:**

   | Variable | Value |
   |---|---|
   | `MAPBOX_TOKEN` | Mapbox token for address autocomplete. Without it the address search returns nothing and reporters fall back to typing a free-text area. Use a token issued for LightWatch alone, and **do not add a URL restriction** — those are Referer-based and the lookup runs server-side, so a restricted token fails every request. |
   | `CRON_SECRET` | Any long random string. Vercel sends it as `Authorization: Bearer …` on the daily cron (`vercel.json` → `/api/clustering/run`). Until it's set that endpoint is open to anyone. |

   **Optional:**

   | Variable | Value |
   |---|---|
   | `GEOCODING_PROVIDER` | `mapbox` (default when `MAPBOX_TOKEN` is set), `google`, or `nominatim`. |
   | `GOOGLE_PLACES_API_KEY` | Only if you set `GEOCODING_PROVIDER=google`. |
   | `PUBLIC_VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT` | Web-push area alerts. Inert until all are set — the subscribe endpoint refuses and the notification bell hides itself, so leaving them unset is safe. Generate a pair with `npx web-push generate-vapid-keys`. |
   | `PUBLIC_SENTRY_DSN` | *(Step 7)* |
   | `WHATSAPP_*` | *(Step 6)* |

   > `PUBLIC_SUPABASE_ANON_KEY` is **not** needed. The server talks to Postgres
   > with the service-role key only; no anon client is ever constructed. Earlier
   > versions of this runbook listed it — setting it is harmless, but don't go
   > hunting for it.

4. Deploy. You'll get a `…vercel.app` URL.

> **Security forcing function:** once Supabase is configured, the app **refuses
> the default `lightwatch-demo` passcode**. You must set your own `ADMIN_PASSCODE`
> or the admin panel won't open. Login is also rate-limited (5 tries per 15 min).

**Verify the deploy is truly live (not demo):**
- The red "running on demo/sample data" warning strip is **absent**.
- No "Demo data" badge on the map.
- The map shows the **"All clear"** empty state (no reports yet) — this is
  expected and correct for a fresh launch.
- Submit a test report → it appears on the map → resolve/hide it from `/admin`.

## 5. Point your domain

1. Register your domain (e.g. `lightwatch242.com`).
2. In Vercel → **Project → Settings → Domains**, add it and follow the DNS
   instructions (an `A` record or `CNAME` at your registrar).
3. Wait for DNS to propagate (minutes to a couple hours). Vercel issues HTTPS
   automatically.

## 6. Connect WhatsApp (when Meta approval clears)

The webhook at `/api/whatsapp/webhook` is already built and waiting.

1. In [Meta for Developers](https://developers.facebook.com), create an app with
   the **WhatsApp** product; complete Business verification.
2. Add these env vars in Vercel and redeploy:
   - `WHATSAPP_VERIFY_TOKEN` — a token you invent
   - `WHATSAPP_TOKEN` — the permanent access token
   - `WHATSAPP_PHONE_NUMBER_ID` — from the WhatsApp product page
   - `WHATSAPP_APP_SECRET` — **required.** Meta → App Settings → Basic → App
     Secret. The webhook verifies every inbound POST's `X-Hub-Signature-256`
     against it and **fails closed**: with no app secret configured, no message
     is accepted at all. This is deliberate — the callback URL is public, and
     without signature checking anyone who finds it could forge reports, mint
     fake "verified" clusters, and unsubscribe real followers. If WhatsApp
     messages verify but never arrive, this is the first thing to check.
3. In Meta's webhook config, set the callback URL to
   `https://<your-domain>/api/whatsapp/webhook`, use your verify token, and
   subscribe to **messages**.

**Verify:** message your WhatsApp number → you get the island menu → complete a
report → it appears on the live map.

## 7. Error monitoring (optional but recommended)

1. Create a Sentry project (platform: SvelteKit), copy its DSN.
2. Add `PUBLIC_SENTRY_DSN` in Vercel, redeploy. Errors now alert you. Until a DSN
   is set, the integration is completely inert.

## 8. Launch-day: beat the cold-start problem

An empty map reads as "dead" to first-time visitors. Best options, in order:

1. **Launch around a real outage** — the next known BPL event fills the map with
   genuine reports and proves the value instantly.
2. **Soft-launch** to one neighbourhood or WhatsApp group so there's baseline
   activity before going wide.
3. The built-in **"All clear" empty state** already makes a quiet map read as
   good news rather than broken.

## 9. Final pre-flight checklist

- [ ] All **13** migrations applied; both cron jobs scheduled
- [ ] `ADMIN_PASSCODE` set to a strong value; `/admin` login works; default is rejected
- [ ] `CRON_SECRET` set (otherwise `/api/clustering/run` is open to anyone)
- [ ] `MAPBOX_TOKEN` set, LightWatch-only, and **not** URL-restricted; address
      autocomplete returns Bahamian streets on the live site
- [ ] No "demo data" warning strip or badge on production
- [ ] Test report submits, clusters, and can be moderated
- [ ] Submitting the *same* area twice from one browser shows "You're already
      counted" rather than a second report — proves the dedupe path is live
- [ ] Domain resolves over HTTPS
- [ ] Privacy, About, FAQ, Contact pages all load
- [ ] Supabase → Advisors reviewed (see note below)
- [ ] (If ready) WhatsApp round-trip works, with `WHATSAPP_APP_SECRET` set
- [ ] (Optional) Sentry receiving events; Vercel Analytics showing traffic

### Supabase advisor findings you can safely ignore

The linter reports these against a correctly configured project. Verified on
the production database — none is a real exposure:

- **"Security Definer View"** on `public_reports` / `public_evidence` (ERROR) —
  intentional. Both views filter `is_hidden = false`, and `public_reports`
  exposes no description, session id, or photo, and rounds coordinates. They
  *are* the public read surface.
- **"RLS Enabled No Policy"** on `contact_messages`, `area_followers`,
  `area_alerts`, `push_subscriptions`, `whatsapp_sessions` (INFO) — this is
  deny-all, which is what you want. The app reaches them via the service-role
  key, which bypasses RLS. Adding policies here would *weaken* it.
- **"Public Can Execute SECURITY DEFINER Function"** on `enqueue_area_alerts`
  and `rls_auto_enable` (WARN) — both are trigger functions; Postgres refuses
  to call them directly, so PostgREST can't either. `is_admin()` only reports
  on its own caller.
- **"Extension in Public"** for `pg_net` (WARN) — cosmetic.

What *would* matter and is worth re-checking after any schema change: `reports`
must keep RLS on with admin-only read, so anon can never pull raw rows with
descriptions and session ids.

---

## Deferred until real national scale (not blocking launch)

- **Shared rate-limit store.** Report/login/contact limiters are per-serverless-
  instance today; move counters to Postgres or Redis so limits hold across
  instances. See `supabase/migrations/README.md`.
- **Realtime throttling.** If you enable live cluster streaming via Supabase
  Realtime, throttle broadcasts under load.
- **Supabase Auth for admins.** Replace the passcode with Supabase Auth +
  `admin_users` once you have more than one moderator.
