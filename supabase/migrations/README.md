# LightWatch242 — Database Migrations

Apply in numeric order:

| # | File | What it does |
|---|------|--------------|
| 0001 | `0001_init_schema.sql` | Tables (FK-dependency order), indexes, `updated_at` triggers |
| 0002 | `0002_rls.sql` | Row Level Security, public rounded views, realtime config |
| 0003 | `0003_clustering.sql` | Cluster formation, damage corroboration, stale expiry |

```bash
# Supabase CLI
supabase db push

# or psql, in order
psql "$DATABASE_URL" -f 0001_init_schema.sql
psql "$DATABASE_URL" -f 0002_rls.sql
psql "$DATABASE_URL" -f 0003_clustering.sql
```

## Key decisions baked into these files

**Writes go through the server, not the client.** There are no client-facing
INSERT/UPDATE/DELETE policies. The service role key (server-side only) performs
every write, so validation, de-duplication, and rate-limiting live in one place.
This is also what keeps the WhatsApp agent scoped to insert-only — enforced at
the route layer, since the service role itself bypasses RLS.

**Clients read only safe surfaces.** `public_reports` (coordinates rounded to
~110 m, no PII, non-hidden only) and `public_evidence` (public items only). Raw
`reports`, `appliance_damage_claims`, and `whatsapp_sessions` are never directly
client-readable. Claims hold PII and are admin-only.

**Realtime rides on clusters, not raw pins.** Supabase Realtime respects RLS and
runs on tables, not views — so streaming raw `reports` would leak exact
coordinates. The live map layer is `outage_events` (verified clusters, which are
the thing that should pulse anyway). A rounded mirror-table upgrade path for live
individual pins is documented at the bottom of `0002_rls.sql`.

**FK on-delete is deliberate.** `reports.outage_event_id` → SET NULL (deleting a
cluster never deletes citizen reports). `appliance_damage_claims.report_id` and
`.outage_event_id` → SET NULL (a claim is a valuable PII record and must survive
report/cluster deletion). `report_evidence.report_id` → CASCADE (evidence belongs
to its report). Normal moderation uses the `is_hidden` soft-delete flag, so hard
deletes are rare regardless.

**Clustering groups by `issue_family`, verifies by unique reporters.** Power-loss
symptoms collapse into one signal; streetlights cluster separately; a cluster is
promoted to verified only when ≥ 3 *distinct* reporters contribute (tunable in
`0003`). Appliance-damage reports don't form clusters — they corroborate against
an existing power-loss event, which is what gives the claim its proof-of-event.

## Transport-agnostic on purpose

Nothing here depends on how WhatsApp is wired. Whether you use the official
WhatsApp Cloud API or a self-hosted adapter, the webhook route writes to the same
`reports` / `whatsapp_sessions` tables. So the Cloud-API-vs-self-hosted decision
does **not** block database work — build the schema now, settle transport before
the public number goes live.

## After first apply

1. Seed at least one `admin_users` row (your auth user id, role `owner`).
2. Schedule expiry with pg_cron:
   `select cron.schedule('expire','*/15 * * * *', $$ select expire_stale_reports() $$);`
3. Schedule cluster reconciliation with pg_cron (required — the per-insert path
   keeps counts via cheap O(1) increments; this restores exact distinct-reporter
   counts, dominant issue type, and member-report display state):
   `select cron.schedule('recompute','* * * * *', $$ select recompute_recent_events() $$);`
4. Confirm `supabase_realtime` includes `outage_events` (added in 0002).

## Load behaviour (mass-event readiness)

- **Reads are edge-cached.** `GET /api/reports` sends `s-maxage=20,
  stale-while-revalidate=40`, so thousands of concurrent map viewers collapse
  into ~one origin query per 20s window instead of one heavy aggregate per
  viewer. This is the single biggest surge lever.
- **Writes are O(1).** `link_report_to_cluster` does an indexed existence check
  plus a single-row update — a nationwide blackout no longer turns each report
  into a full-cluster rescan. `recompute_recent_events` (cron, above) does the
  authoritative reconciliation off the hot path.
- **Not yet hardened (fine until real national scale):** per-instance rate-limit
  counters should move to a shared store (Postgres/Redis) so the limit holds
  across serverless instances; and if Realtime cluster streaming is enabled,
  broadcasts should be throttled under load. See the project README roadmap.
