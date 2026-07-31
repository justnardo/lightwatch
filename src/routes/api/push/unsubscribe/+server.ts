import { json } from '@sveltejs/kit';
import { getProvider } from '$lib/server/data/provider';
import { PUSH_PHONE_PREFIX, pushIdFor } from '$lib/server/push';
import type { RequestHandler } from './$types';

/**
 * Stop alerts for one area on this device — or for everything when no
 * island/area is given (also drops the stored subscription).
 */
export const POST: RequestHandler = async ({ request }) => {
	let body: { endpoint?: unknown; island?: unknown; area?: unknown };
	try {
		body = await request.json();
	} catch {
		return json({ ok: false, error: 'Invalid request.' }, { status: 400 });
	}
	if (typeof body.endpoint !== 'string' || body.endpoint.length === 0) {
		return json({ ok: false, error: 'Invalid request.' }, { status: 400 });
	}

	const provider = await getProvider();
	const id = pushIdFor(body.endpoint);
	const phone = `${PUSH_PHONE_PREFIX}${id}`;
	if (typeof body.island === 'string' && typeof body.area === 'string') {
		await provider.unfollowAreaByPhone(phone, body.island, body.area);
	} else {
		await provider.unfollowAll(phone);
		await provider.deletePushSubscription(id);
	}
	return json({ ok: true });
};
