import { json } from '@sveltejs/kit';
import { env } from '$env/dynamic/private';
import { drainAlerts } from '$lib/server/alerts';
import { getProvider } from '$lib/server/data/provider';
import { sendWhatsAppText } from '$lib/server/whatsapp/send';
import type { RequestHandler } from './$types';

/**
 * Maintenance trigger — expire stale reports and quiet events, then deliver
 * any area alerts those transitions produced. The same pass also runs on
 * every public GET /api/reports, so with any traffic at all this endpoint is
 * a belt-and-braces scheduler hook, not the only drain.
 *
 * When CRON_SECRET is set (Vercel injects it as `Authorization: Bearer
 * <CRON_SECRET>` on cron invocations), callers must present it — otherwise
 * the endpoint stays open for manual/demo use.
 */
async function runMaintenance(authorization: string | null): Promise<Response> {
	if (env.CRON_SECRET && authorization !== `Bearer ${env.CRON_SECRET}`) {
		return json({ ok: false, error: 'Unauthorized.' }, { status: 401 });
	}
	const provider = await getProvider();
	await provider.runMaintenance();
	const alertsSent = await drainAlerts(provider, sendWhatsAppText);
	return json({ ok: true, alertsSent });
}

/** Vercel cron sends GET. */
export const GET: RequestHandler = ({ request }) =>
	runMaintenance(request.headers.get('authorization'));

export const POST: RequestHandler = ({ request }) =>
	runMaintenance(request.headers.get('authorization'));
