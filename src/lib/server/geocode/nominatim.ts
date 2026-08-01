/**
 * OpenStreetMap / Nominatim — the keyless default.
 *
 * Free and needs no account, which makes it the right thing to ship with so the
 * feature works out of the box. Two honest limits: OSM street coverage in The
 * Bahamas is good around Nassau and thin on the Family Islands, and the public
 * instance's usage policy asks for no more than one request a second and no
 * heavy per-keystroke autocomplete. The endpoint in front of this debounces,
 * caches and throttles for that reason. For real traffic, set a Google or
 * Mapbox key and this provider steps aside.
 */

import type { PlaceSuggestion } from '$lib/types';
import { toSuggestion, USER_AGENT, type GeocodeProvider } from './provider';

const ENDPOINT = 'https://nominatim.openstreetmap.org/search';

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
			const url = new URL(ENDPOINT);
			url.searchParams.set('q', query);
			url.searchParams.set('format', 'jsonv2');
			url.searchParams.set('addressdetails', '1');
			url.searchParams.set('limit', '8');
			// Hard restriction: nothing outside The Bahamas can be returned,
			// however closely it matches what was typed.
			url.searchParams.set('countrycodes', 'bs');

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
