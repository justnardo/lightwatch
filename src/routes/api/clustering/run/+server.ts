import { json } from '@sveltejs/kit';
import { drainAlerts } from '$lib/server/alerts';
import { getProvider } from '$lib/server/data/provider';
import { sendWhatsAppText } from '$lib/server/whatsapp/send';
import type { RequestHandler } from './$types';

/**
 * Maintenance trigger — expire stale reports and quiet events, then deliver
 * any area alerts those transitions produced.
 * Safe to call from a scheduler (Vercel cron) or manually. In live mode the
 * heavy lifting also runs in Postgres via pg_cron (see migrations README).
 */
export const POST: RequestHandler = async () => {
	const provider = await getProvider();
	await provider.runMaintenance();
	const alertsSent = await drainAlerts(provider, sendWhatsAppText);
	return json({ ok: true, alertsSent });
};
