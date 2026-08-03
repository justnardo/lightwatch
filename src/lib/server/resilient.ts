/**
 * Degradable reads for the public map.
 *
 * LightWatch is an outage tracker: the moment it matters most is a mass
 * event, which is also when a dependency wobble is most likely. When Supabase
 * went unreachable behind Cloudflare (a 522), the homepage load threw and
 * visitors got an error page instead of the map — see Sentry
 * `listActiveNotices: <!DOCTYPE html>` and friends on `GET /`.
 *
 * A read that fails here returns a fallback plus `ok: false`, and the caller
 * MUST pass that flag through to the UI. An empty result rendered as "all
 * clear" would be worse than the error page it replaced: during an
 * island-wide outage it would tell people everything is fine.
 *
 * Failures are still reported to Sentry, so degrading never hides a real
 * problem — it just stops that problem reaching the visitor as a 500.
 */

import * as Sentry from '@sentry/sveltekit';

export interface Degradable<T> {
	value: T;
	/** False when the read failed and `value` is the fallback, not real data. */
	ok: boolean;
}

/** Run a read, falling back instead of throwing. Reports failures to Sentry. */
export async function readOr<T>(
	label: string,
	fallback: T,
	read: () => Promise<T>
): Promise<Degradable<T>> {
	try {
		return { value: await read(), ok: true };
	} catch (error) {
		Sentry.captureException(error, { tags: { degraded: label } });
		console.error(`[degraded] ${label}:`, error);
		return { value: fallback, ok: false };
	}
}

/**
 * Run best-effort background work (the maintenance pass). Its failure must
 * never cost a visitor the page — the cron in Postgres runs the same work
 * every 15 minutes regardless.
 */
export async function tryRun(label: string, run: () => Promise<unknown>): Promise<boolean> {
	try {
		await run();
		return true;
	} catch (error) {
		Sentry.captureException(error, { tags: { degraded: label } });
		console.error(`[degraded] ${label}:`, error);
		return false;
	}
}
