/**
 * Address lookup, restricted to The Bahamas.
 *
 * Deliberately behind an interface: the curated settlement list can't name
 * every street, but a paid geocoder is a running cost and an outage-time
 * dependency, so which one is in use has to be a deployment decision rather
 * than something baked into the form. Set no key and the free OpenStreetMap
 * endpoint is used; set GOOGLE_PLACES_API_KEY or MAPBOX_TOKEN and that provider
 * takes over with no other change.
 *
 * Every provider restricts to The Bahamas at the API level (`countrycodes=bs`,
 * `regionCode: 'BS'`, `country=bs`) AND has its results bounds-checked here, so
 * a similarly-named street in Florida can never appear in the list.
 */

import { BAHAMAS_BOUNDS, nearestArea, nearestIsland, preciseCoord } from '$lib/constants';
import type { PlaceSuggestion } from '$lib/types';

export interface GeocodeProvider {
	readonly name: string;
	/** Street-level matches for a partial query, already restricted to The Bahamas. */
	search(query: string, island: string | null): Promise<PlaceSuggestion[]>;
}

/** Identifies this app to OpenStreetMap, whose policy requires a real contact. */
export const USER_AGENT = 'LightWatch242/1.0 (+https://lightwatch242.com)';

export function inBahamas(lat: number, lng: number): boolean {
	return (
		Number.isFinite(lat) &&
		Number.isFinite(lng) &&
		lat >= BAHAMAS_BOUNDS.minLat &&
		lat <= BAHAMAS_BOUNDS.maxLat &&
		lng >= BAHAMAS_BOUNDS.minLng &&
		lng <= BAHAMAS_BOUNDS.maxLng
	);
}

/**
 * Build a suggestion, or null if the result is outside The Bahamas, has no
 * usable coordinates, or sits on an island other than the one being filtered
 * for. The island is taken from the coordinates rather than the provider's own
 * address fields, which disagree between providers and are often absent.
 */
export function toSuggestion(
	label: string,
	areaHint: string | null,
	lat: number,
	lng: number,
	wantIsland: string | null
): PlaceSuggestion | null {
	if (!inBahamas(lat, lng)) return null;
	const island = nearestIsland(lat, lng);
	if (!island) return null;
	if (wantIsland && island !== wantIsland) return null;
	// Every report needs a grouping key or it clusters alone. Providers disagree
	// about which address field carries the neighbourhood and often omit it
	// entirely in The Bahamas, so fall back to the nearest known settlement and
	// finally to the island itself.
	const area = (areaHint ?? '').trim() || nearestArea(island, lat, lng)?.area || island;
	return {
		label: label.trim(),
		area,
		island,
		latitude: preciseCoord(lat),
		longitude: preciseCoord(lng),
		kind: 'street'
	};
}
