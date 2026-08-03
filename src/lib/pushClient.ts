/**
 * Browser side of area push alerts. Server counterpart: $lib/server/push.ts.
 *
 * Support matrix worth knowing: Android Chrome works in the browser tab;
 * iOS (16.4+) only exposes the Push API once the site is installed to the
 * home screen — `pushSupport()` distinguishes the two so the UI can tell
 * iPhone users to install first.
 */

import { env as publicEnv } from '$env/dynamic/public';
import { readJson, writeJson } from '$lib/safeStorage';

export type PushSupport = 'supported' | 'needs-install' | 'unsupported';

export function isIos(): boolean {
	return (
		/iP(hone|ad|od)/.test(navigator.userAgent) ||
		// iPadOS masquerades as macOS but has touch
		(navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)
	);
}

export function isStandalone(): boolean {
	return (
		window.matchMedia('(display-mode: standalone)').matches ||
		(navigator as unknown as { standalone?: boolean }).standalone === true
	);
}

export function pushSupport(): PushSupport {
	if (!publicEnv.PUBLIC_VAPID_PUBLIC_KEY) return 'unsupported';
	if ('serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window) {
		return 'supported';
	}
	// iOS Safari hides the Push API until the app is on the home screen.
	if (isIos() && !isStandalone()) return 'needs-install';
	return 'unsupported';
}

function urlBase64ToUint8Array(base64: string): Uint8Array<ArrayBuffer> {
	const padding = '='.repeat((4 - (base64.length % 4)) % 4);
	const raw = atob((base64 + padding).replace(/-/g, '+').replace(/_/g, '/'));
	const bytes = new Uint8Array(new ArrayBuffer(raw.length));
	for (let i = 0; i < raw.length; i++) bytes[i] = raw.charCodeAt(i);
	return bytes;
}

const STORE_KEY = 'lw-push-areas';

function followedAreas(): Record<string, true> {
	return readJson<Record<string, true>>(STORE_KEY, {});
}

function setFollowed(island: string, area: string, on: boolean): void {
	const map = followedAreas();
	const key = `${island}|${area}`;
	if (on) map[key] = true;
	else delete map[key];
	// Blocked storage only costs the local "following" badge; the real
	// subscription lives server-side against the push endpoint.
	writeJson(STORE_KEY, map);
}

export function isFollowedLocally(island: string, area: string): boolean {
	return (
		followedAreas()[`${island}|${area}`] === true &&
		'Notification' in window &&
		Notification.permission === 'granted'
	);
}

/** Returns true on success; throws Error with a user-presentable message. */
export async function subscribeToArea(island: string, area: string): Promise<boolean> {
	const permission = await Notification.requestPermission();
	if (permission !== 'granted') {
		throw new Error(
			'Notifications are blocked for this site — enable them in your browser settings to get alerts.'
		);
	}
	const vapidKey = publicEnv.PUBLIC_VAPID_PUBLIC_KEY;
	if (!vapidKey) throw new Error('Push notifications are not enabled on this deployment.');
	const registration = await navigator.serviceWorker.ready;
	let subscription = await registration.pushManager.getSubscription();
	if (!subscription) {
		subscription = await registration.pushManager.subscribe({
			userVisibleOnly: true,
			applicationServerKey: urlBase64ToUint8Array(vapidKey)
		});
	}
	const res = await fetch('/api/push/subscribe', {
		method: 'POST',
		headers: { 'content-type': 'application/json' },
		body: JSON.stringify({ subscription: subscription.toJSON(), island, area })
	});
	const body = await res.json();
	if (!body.ok) throw new Error(body.error ?? 'Could not enable alerts — please try again.');
	setFollowed(island, area, true);
	return true;
}

export async function unsubscribeFromArea(island: string, area: string): Promise<void> {
	const registration = await navigator.serviceWorker.ready;
	const subscription = await registration.pushManager.getSubscription();
	if (subscription) {
		await fetch('/api/push/unsubscribe', {
			method: 'POST',
			headers: { 'content-type': 'application/json' },
			body: JSON.stringify({ endpoint: subscription.endpoint, island, area })
		});
	}
	setFollowed(island, area, false);
}
