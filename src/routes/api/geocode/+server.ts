/**
 * Address suggestions for the report form, restricted to The Bahamas.
 *
 * Proxied through the server rather than called from the browser so that the
 * provider key is never shipped to the client, the Bahamas restriction can't be
 * edited away in devtools, and repeated lookups are answered from cache instead
 * of billing a provider again. The client debounces and matches the built-in
 * settlement list locally first, so this is only reached for genuine
 * street-level searches.
 */

import { json } from '@sveltejs/kit';
import { getGeocodeProvider } from '$lib/server/geocode';
import { getSessionId } from '$lib/server/session';
import type { PlaceSuggestion } from '$lib/types';
import type { RequestHandler } from './$types';

const MIN_QUERY_LEN = 3;
const MAX_QUERY_LEN = 120;
const CACHE_TTL_MS = 10 * 60_000;
const CACHE_MAX = 500;
/** Generous: one reporter typing an address is many keystrokes, even debounced. */
const MAX_LOOKUPS_PER_MINUTE = 40;

const cache = new Map<string, { at: number; suggestions: PlaceSuggestion[] }>();
const hits = new Map<string, number[]>();

function cacheGet(key: string): PlaceSuggestion[] | null {
	const entry = cache.get(key);
	if (!entry) return null;
	if (Date.now() - entry.at > CACHE_TTL_MS) {
		cache.delete(key);
		return null;
	}
	return entry.suggestions;
}

function cacheSet(key: string, suggestions: PlaceSuggestion[]): void {
	if (cache.size >= CACHE_MAX) {
		for (const k of [...cache.keys()].slice(0, Math.floor(CACHE_MAX / 2))) cache.delete(k);
	}
	cache.set(key, { at: Date.now(), suggestions });
}

function rateLimited(key: string): boolean {
	const since = Date.now() - 60_000;
	const recent = (hits.get(key) ?? []).filter((t) => t >= since);
	if (recent.length >= MAX_LOOKUPS_PER_MINUTE) {
		hits.set(key, recent);
		return true;
	}
	recent.push(Date.now());
	hits.set(key, recent);
	if (hits.size > 5_000) {
		for (const k of [...hits.keys()].slice(0, 2_500)) hits.delete(k);
	}
	return false;
}

export const GET: RequestHandler = async ({ url, cookies, setHeaders }) => {
	const query = (url.searchParams.get('q') ?? '').trim();
	const island = (url.searchParams.get('island') ?? '').trim() || null;

	// Too short to be meaningful, and short prefixes are the expensive ones —
	// they match half the country and get typed through in a fraction of a second.
	if (query.length < MIN_QUERY_LEN || query.length > MAX_QUERY_LEN) {
		return json({ ok: true, suggestions: [] });
	}

	const provider = getGeocodeProvider();
	if (!provider) return json({ ok: true, suggestions: [] });

	const key = `${island ?? '*'}|${query.toLowerCase()}`;
	const cached = cacheGet(key);
	if (cached) {
		setHeaders({ 'cache-control': 'private, max-age=600' });
		return json({ ok: true, suggestions: cached });
	}

	if (rateLimited(getSessionId(cookies))) {
		return json({ ok: true, suggestions: [] });
	}

	try {
		const suggestions = await provider.search(query, island);
		cacheSet(key, suggestions);
		setHeaders({ 'cache-control': 'private, max-age=600' });
		return json({ ok: true, suggestions });
	} catch (error) {
		// A geocoder being down, rate-limiting us, or timing out must never block
		// a report: the client still has its offline settlement list, the
		// location button and free text.
		console.error('[geocode] lookup failed:', error);
		return json({ ok: true, suggestions: [] });
	}
};
