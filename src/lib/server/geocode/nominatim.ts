/**
 * OpenStreetMap / Nominatim — opt-in, via GEOCODING_PROVIDER=nominatim.
 *
 * Free and needs no account, but deliberately not the default. Its usage policy
 * asks for no more than one request a second and no heavy per-keystroke
 * autocomplete, and a serverless deployment can't honestly promise a global
 * rate because instances don't share a counter. Aiming an unattended app at a
 * free community service is the wrong side of that bargain, so it takes a
 * deliberate flag. Requests are spaced best-effort per instance below.
 *
 * Coverage caveat too: OSM addresses are decent around Nassau and thin on the
 * Family Islands. For real traffic, set a Google or Mapbox key, or self-host.
 */

import type { PlaceSuggestion } from '$lib/types';
import {
	islandCentre,
	PROVIDER_LIMIT,
	toSuggestion,
	USER_AGENT,
	type GeocodeProvider
} from './provider';

const ENDPOINT = 'https://nominatim.openstreetmap.org/search';

/** OpenStreetMap's public instance asks for at most one request a second. */
const MIN_INTERVAL_MS = 1_000;
/** Longer than this and the reporter is better served by an empty list. */
const MAX_WAIT_MS = 1_200;
let nextSlotAt = 0;

/**
 * Best-effort spacing, per instance. Serverless means several instances may run
 * at once, so this cannot guarantee a global rate — it bounds the damage from
 * one instance and keeps a burst of keystrokes from becoming a burst of
 * requests. The real protection is that this provider is opt-in (see index.ts);
 * anything beyond light use wants a self-hosted Nominatim.
 *
 * Returns false when the wait would be long enough to be worth skipping.
 */
async function takeSlot(): Promise<boolean> {
	const now = Date.now();
	const wait = Math.max(0, nextSlotAt - now);
	if (wait > MAX_WAIT_MS) return false;
	nextSlotAt = Math.max(now, nextSlotAt) + MIN_INTERVAL_MS;
	if (wait > 0) await new Promise((resolve) => setTimeout(resolve, wait));
	return true;
}

interface NominatimRow {
	lat: string;
	lon: string;
	display_name?: string;
	name?: string;
	address?: Record<string, string>;
}

/**
 * Split into neighbourhood-level and city-level. The city is a poor clustering
 * key — "Nassau" would swallow all of New Providence — so it's only offered as
 * the last resort, behind the nearest curated settlement.
 */
function areasOf(address: Record<string, string> | undefined): {
	fine: string | null;
	coarse: string | null;
} {
	if (!address) return { fine: null, coarse: null };
	return {
		fine:
			address.suburb ??
			address.neighbourhood ??
			address.quarter ??
			address.village ??
			address.hamlet ??
			null,
		coarse: address.town ?? address.city_district ?? address.city ?? null
	};
}

/**
 * Nominatim's display_name is the full postal chain ending in "The Bahamas",
 * which is noise in a Bahamian-only picker. Keep the first three parts.
 */
function labelOf(row: NominatimRow): string {
	const full = row.display_name ?? row.name ?? '';
	return full.split(',').slice(0, 3).join(',').trim();
}

export function createNominatimProvider(): GeocodeProvider {
	return {
		name: 'nominatim',
		async search(query: string, island: string | null): Promise<PlaceSuggestion[]> {
			// Dropping the lookup is the right failure here: the caller still has
			// the on-device settlement list, so the reporter sees suggestions
			// either way, and we stay inside the shared instance's rate policy.
			if (!(await takeSlot())) return [];
			const url = new URL(ENDPOINT);
			url.searchParams.set('q', query);
			url.searchParams.set('format', 'jsonv2');
			url.searchParams.set('addressdetails', '1');
			url.searchParams.set('limit', String(PROVIDER_LIMIT));
			// Hard restriction: nothing outside The Bahamas can be returned,
			// however closely it matches what was typed.
			url.searchParams.set('countrycodes', 'bs');
			// Rank toward the chosen island. Unbounded (no bounded=1) so this
			// only biases — a match just outside the box still comes back and is
			// filtered on island afterwards.
			const centre = islandCentre(island);
			if (centre) {
				const [lat, lng] = centre;
				url.searchParams.set('viewbox', [lng - 0.6, lat - 0.6, lng + 0.6, lat + 0.6].join(','));
			}

			const res = await fetch(url, {
				headers: { 'user-agent': USER_AGENT, 'accept-language': 'en' }
			});
			if (!res.ok) throw new Error(`nominatim: ${res.status}`);
			const rows = (await res.json()) as NominatimRow[];
			return rows
				.map((row) => {
					const { fine, coarse } = areasOf(row.address);
					return toSuggestion(labelOf(row), fine, coarse, Number(row.lat), Number(row.lon), island);
				})
				.filter((s): s is PlaceSuggestion => s !== null);
		}
	};
}
