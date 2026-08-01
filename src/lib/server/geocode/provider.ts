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

import {
	AREA_SUGGEST_MAX_KM,
	BAHAMAS_BOUNDS,
	ISLAND_COORDS,
	nearestArea,
	nearestIsland,
	preciseCoord
} from '$lib/constants';
import type { PlaceSuggestion } from '$lib/types';

export interface GeocodeProvider {
	readonly name: string;
	/** Street-level matches for a partial query, already restricted to The Bahamas. */
	search(query: string, island: string | null): Promise<PlaceSuggestion[]>;
}

/**
 * How many results to ask a provider for. Higher than we display on purpose:
 * the island filter is applied to what comes back, so a query has to survive
 * being ranked against the whole country before it reaches the reporter.
 */
export const PROVIDER_LIMIT = 10;

/**
 * Centre of the island the reporter has selected, for biasing a provider's
 * ranking toward it.
 *
 * Without this, "bay street" on New Providence returned nothing: The Bahamas
 * has a Bay Street on Eleuthera, Harbour Island and Abaco, the provider ranked
 * those into its result budget first, and the island filter then discarded
 * every one of them. Telling the provider where we care about is the fix;
 * filtering its output is only the safety net behind it.
 */
export function islandCentre(island: string | null): [number, number] | null {
	if (!island) return null;
	return ISLAND_COORDS[island] ?? null;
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
 *
 * Picking the area is the subtle part, because it is the clustering key:
 *
 *  1. `fineHint` — a neighbourhood-level name from the provider. Best answer.
 *  2. the nearest curated settlement, if one is close enough. Preferred over a
 *     city name because it's the vocabulary area pages, follow-alerts and the
 *     existing clusters already speak, and because it's the right size. A real
 *     Mapbox result for Bay Street carries no neighbourhood and offers only
 *     "Nassau" — clustering on that would put the whole island in one cluster,
 *     where the curated list says "Shirley Street", 450 m away.
 *  3. `coarseHint` — the provider's city/town. Only when nothing curated is
 *     near, which in practice means the Family Islands.
 *  4. the island itself, so a report can always be grouped somehow.
 */
export function toSuggestion(
	label: string,
	fineHint: string | null,
	coarseHint: string | null,
	lat: number,
	lng: number,
	wantIsland: string | null
): PlaceSuggestion | null {
	if (!inBahamas(lat, lng)) return null;
	const island = nearestIsland(lat, lng);
	if (!island) return null;
	if (wantIsland && island !== wantIsland) return null;
	const near = nearestArea(island, lat, lng);
	const curated = near && near.distanceKm <= AREA_SUGGEST_MAX_KM ? near.area : null;
	const area = (fineHint ?? '').trim() || curated || (coarseHint ?? '').trim() || island;
	return {
		label: label.trim(),
		area,
		island,
		latitude: preciseCoord(lat),
		longitude: preciseCoord(lng),
		kind: 'street'
	};
}
