/**
 * Web-push delivery for area alerts.
 *
 * Devices subscribe on an area page; the subscription is stored keyed by an
 * endpoint hash and the device follows the area as `push:<id>`. Alerts ride
 * the same outbox as WhatsApp — drainAlerts() hands `push:` rows here.
 *
 * Inert until VAPID keys are configured (PUBLIC_VAPID_PUBLIC_KEY +
 * VAPID_PRIVATE_KEY): the subscribe endpoint refuses and the bell UI hides.
 * Generate keys once with `npx web-push generate-vapid-keys`.
 */

import { createHash } from 'node:crypto';
import webpush from 'web-push';
import { env } from '$env/dynamic/private';
import { env as publicEnv } from '$env/dynamic/public';
import { areaPath } from '$lib/slug';
import type { AreaAlert } from '$lib/types';
import type { DataProvider } from './data/provider';

export const PUSH_PHONE_PREFIX = 'push:';

export function pushConfigured(): boolean {
	return Boolean(publicEnv.PUBLIC_VAPID_PUBLIC_KEY && env.VAPID_PRIVATE_KEY);
}

/** Stable device id for a subscription endpoint (also the storage key). */
export function pushIdFor(endpoint: string): string {
	return createHash('sha256').update(endpoint).digest('hex').slice(0, 32);
}

/** Notification copy per alert kind — shorter than the WhatsApp texts and
 * without the reply mechanics (STOP / 1-2 answers) that only exist there. */
export function pushPayload(alert: AreaAlert): {
	title: string;
	body: string;
	url: string;
	tag: string;
} {
	const url = `${areaPath(alert.island, alert.area)}?utm_source=push&utm_medium=notification`;
	const tag = `lw-${alert.eventId}`;
	switch (alert.kind) {
		case 'verified':
			return {
				title: `⚡ Verified outage in ${alert.area}`,
				body: `Multiple neighbours have confirmed the outage in ${alert.area}, ${alert.island}. Tap for live status.`,
				url,
				tag
			};
		case 'possibly_restored':
			return {
				title: `🔌 Power may be back in ${alert.area}`,
				body: `Reports have gone quiet in ${alert.area}, ${alert.island}. Tap to confirm whether your power is back.`,
				url,
				tag
			};
		case 'resolved':
			return {
				title: `✅ ${alert.area} outage restored`,
				body: `The outage in ${alert.area}, ${alert.island} has been marked restored.`,
				url,
				tag
			};
		case 'moderator_update':
			return {
				title: `📣 Update for ${alert.area}`,
				body: alert.note ?? `New update on the ${alert.area} outage.`,
				url,
				tag
			};
	}
}

/**
 * Deliver one alert to one push device. Expired/revoked subscriptions
 * (404/410 from the push service) are pruned along with their follows so
 * the outbox never accumulates dead devices.
 */
export async function sendPushAlert(provider: DataProvider, alert: AreaAlert): Promise<void> {
	const id = alert.phone.slice(PUSH_PHONE_PREFIX.length);
	const subscription = await provider.getPushSubscription(id);
	if (!subscription) {
		await provider.unfollowAll(alert.phone);
		return;
	}

	webpush.setVapidDetails(
		env.VAPID_SUBJECT || 'mailto:contact@lightwatch242.com',
		publicEnv.PUBLIC_VAPID_PUBLIC_KEY!,
		env.VAPID_PRIVATE_KEY!
	);

	try {
		await webpush.sendNotification(
			{ endpoint: subscription.endpoint, keys: subscription.keys },
			JSON.stringify(pushPayload(alert)),
			// Outage news goes stale fast; don't deliver hours-old alerts to a
			// phone that just came back online.
			{ TTL: 4 * 3600 }
		);
	} catch (err) {
		const status = (err as { statusCode?: number }).statusCode;
		if (status === 404 || status === 410) {
			await provider.deletePushSubscription(id);
			await provider.unfollowAll(alert.phone);
			return;
		}
		throw err;
	}
}
