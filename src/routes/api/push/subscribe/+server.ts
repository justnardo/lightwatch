import { json } from '@sveltejs/kit';
import { ISLANDS } from '$lib/constants';
import { getProvider } from '$lib/server/data/provider';
import { PUSH_PHONE_PREFIX, pushConfigured, pushIdFor } from '$lib/server/push';
import type { PushSubscriptionJson } from '$lib/types';
import type { RequestHandler } from './$types';

/** Enable outage alerts for one area on this device. */
export const POST: RequestHandler = async ({ request }) => {
	if (!pushConfigured()) {
		return json({ ok: false, error: 'Push notifications are not enabled.' }, { status: 503 });
	}

	let body: {
		subscription?: Partial<PushSubscriptionJson>;
		island?: unknown;
		area?: unknown;
	};
	try {
		body = await request.json();
	} catch {
		return json({ ok: false, error: 'Invalid request.' }, { status: 400 });
	}

	const sub = body.subscription;
	const island = typeof body.island === 'string' ? body.island : '';
	const area = typeof body.area === 'string' ? body.area.trim().slice(0, 80) : '';
	if (
		!sub ||
		typeof sub.endpoint !== 'string' ||
		!sub.endpoint.startsWith('https://') ||
		typeof sub.keys?.p256dh !== 'string' ||
		typeof sub.keys?.auth !== 'string' ||
		!(ISLANDS as readonly string[]).includes(island) ||
		area.length === 0
	) {
		return json({ ok: false, error: 'Invalid subscription.' }, { status: 400 });
	}

	const provider = await getProvider();
	const id = pushIdFor(sub.endpoint);
	await provider.savePushSubscription(id, {
		endpoint: sub.endpoint,
		keys: { p256dh: sub.keys.p256dh, auth: sub.keys.auth }
	});
	await provider.followArea(`${PUSH_PHONE_PREFIX}${id}`, island, area);
	return json({ ok: true });
};
