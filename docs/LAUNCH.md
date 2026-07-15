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
10. `0010_power_cycling.sql`

Then schedule the two background jobs (SQL Editor):

```sql
select cron.schedule('expire',   '*/15 * * * *', $$ select expire_stale_reports()   $$);
select cron.schedule('recompute','*   * * * *', $$ select recompute_recent_events() $$);
```

> If `cron.schedule` errors, enable the **pg_cron** extension first under
> Database → Extensions, then re-run.

**Verify:** Table Editor shows `reports`, `outage_events`, `contact_messages`,
`notices`, etc., all empty.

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

   | Variable | Value |
   |---|---|
   | `PUBLIC_SUPABASE_URL` | from Step 1 |
   | `PUBLIC_SUPABASE_ANON_KEY` | from Step 1 |
   | `SUPABASE_SERVICE_ROLE_KEY` | from Step 1 (secret) |
   | `ADMIN_PASSCODE` | **a strong passcode you choose** (required — see note) |
   | `ADMIN_COOKIE_SECRET` | a long random string |
   | `PUBLIC_SENTRY_DSN` | *(optional, Step 7)* |
   | `WHATSAPP_*` | *(later, Step 6)* |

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

- [ ] All 10 migrations applied; both cron jobs scheduled
- [ ] `ADMIN_PASSCODE` set to a strong value; `/admin` login works; default is rejected
- [ ] No "demo data" warning strip or badge on production
- [ ] Test report submits, clusters, and can be moderated
- [ ] Domain resolves over HTTPS
- [ ] Privacy, About, FAQ, Contact pages all load
- [ ] (If ready) WhatsApp round-trip works
- [ ] (Optional) Sentry receiving events; Vercel Analytics showing traffic

---

## Deferred until real national scale (not blocking launch)

- **Shared rate-limit store.** Report/login/contact limiters are per-serverless-
  instance today; move counters to Postgres or Redis so limits hold across
  instances. See `supabase/migrations/README.md`.
- **Realtime throttling.** If you enable live cluster streaming via Supabase
  Realtime, throttle broadcasts under load.
- **Supabase Auth for admins.** Replace the passcode with Supabase Auth +
  `admin_users` once you have more than one moderator.
