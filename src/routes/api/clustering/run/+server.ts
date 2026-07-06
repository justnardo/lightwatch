import { json } from '@sveltejs/kit';
import { getProvider } from '$lib/server/data/provider';
import type { RequestHandler } from './$types';

/**
 * Maintenance trigger — expire stale reports and quiet events.
 * Safe to call from a scheduler (Vercel cron) or manually. In live mode the
 * heavy lifting also runs in Postgres via pg_cron (see migrations README).
 */
export const POST: RequestHandler = async () => {
	const provider = await getProvider();
	await provider.runMaintenance();
	return json({ ok: true });
};
