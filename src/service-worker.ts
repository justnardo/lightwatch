/// <reference types="@sveltejs/kit" />
/// <reference no-default-lib="true"/>
/// <reference lib="esnext" />
/// <reference lib="webworker" />

// Offline support: pre-cache the app shell, then serve network-first with a
// cache fallback so the last-seen map data and pages survive signal loss —
// exactly the moment (storm, outage) this app is needed most.

const sw = self as unknown as ServiceWorkerGlobalScope;

import { build, files, version } from '$service-worker';

const CACHE = `lightwatch-${version}`;
// App shell: hashed build assets + everything in /static (icons, manifest, logo).
const ASSETS = [...build, ...files];

sw.addEventListener('install', (event) => {
	event.waitUntil(
		caches
			.open(CACHE)
			.then((cache) => cache.addAll(ASSETS))
			.then(() => sw.skipWaiting())
	);
});

sw.addEventListener('activate', (event) => {
	event.waitUntil(
		caches.keys().then(async (keys) => {
			await Promise.all(keys.filter((key) => key !== CACHE).map((key) => caches.delete(key)));
			await sw.clients.claim();
		})
	);
});

// Area alerts arrive as push messages with {title, body, url, tag} payloads
// (see $lib/server/push.ts). `tag` collapses repeat updates for the same
// outage event into one notification instead of stacking.
sw.addEventListener('push', (event) => {
	let data: { title?: string; body?: string; url?: string; tag?: string } = {};
	try {
		data = event.data?.json() ?? {};
	} catch {
		// non-JSON push (shouldn't happen) — show a generic notification
	}
	event.waitUntil(
		sw.registration.showNotification(data.title ?? 'LightWatch242', {
			body: data.body ?? 'New outage update for an area you follow.',
			icon: '/icon-192.png',
			badge: '/icon-192.png',
			tag: data.tag,
			data: { url: data.url ?? '/' }
		})
	);
});

sw.addEventListener('notificationclick', (event) => {
	event.notification.close();
	const url = (event.notification.data as { url?: string })?.url ?? '/';
	event.waitUntil(
		sw.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(async (windows) => {
			const existing = windows[0];
			if (existing) {
				await existing.navigate(url);
				return existing.focus();
			}
			return sw.clients.openWindow(url);
		})
	);
});

sw.addEventListener('fetch', (event) => {
	const { request } = event;
	if (request.method !== 'GET') return;

	const url = new URL(request.url);
	// Cross-origin (map tiles, Sentry, analytics): straight to the network.
	if (url.origin !== sw.location.origin) return;
	// Never cache moderation or webhook surfaces.
	if (url.pathname.startsWith('/admin') || url.pathname.startsWith('/api/whatsapp')) return;

	// Hashed build assets are immutable — cache-first.
	if (ASSETS.includes(url.pathname)) {
		event.respondWith(
			caches.open(CACHE).then(async (cache) => (await cache.match(request)) ?? fetch(request))
		);
		return;
	}

	// Pages and /api/reports: network-first, falling back to the last good copy
	// so an offline user still sees the most recent outage picture.
	event.respondWith(
		(async () => {
			const cache = await caches.open(CACHE);
			try {
				const response = await fetch(request);
				if (response.ok) cache.put(request, response.clone());
				return response;
			} catch {
				const cached = await cache.match(request);
				if (cached) return cached;
				if (request.mode === 'navigate') {
					const home = await cache.match('/');
					if (home) return home;
				}
				return new Response('You appear to be offline and this page has not been saved yet.', {
					status: 503,
					headers: { 'content-type': 'text/plain' }
				});
			}
		})()
	);
});
