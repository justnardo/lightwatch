/**
 * Mapbox Geocoding — 100k free requests a month, which at this app's volume is
 * effectively free.
 *
 * Licensing note worth keeping in view: Mapbox's cheap "temporary geocoding"
 * tier does not permit storing the results, and this app stores the coordinate
 * on the report. Coordinates the device measured itself (the "Use my location"
 * path) carry no such restriction — only the ones that come back from here do.
 * Check your plan's terms before making this the production provider.
 */

import { BAHAMAS_BOUNDS } from '$lib/constants';
import type { PlaceSuggestion } from '$lib/types';
import { toSuggestion, type GeocodeProvider } from './provider';

const ENDPOINT = 'https://api.mapbox.com/geocoding/v5/mapbox.places';

interface MapboxFeature {
	place_name?: string;
	text?: string;
	center?: [number, number];
	context?: Array<{ id?: string; text?: string }>;
}

/** Mapbox nests the neighbourhood in `context`, keyed by id prefix. */
function areaOf(feature: MapboxFeature): string | null {
	const order = ['neighborhood', 'locality', 'place'];
	for (const prefix of order) {
		const hit = feature.context?.find((c) => c.id?.startsWith(`${prefix}.`));
		if (hit?.text) return hit.text;
	}
	return null;
}

export function createMapboxProvider(token: string): GeocodeProvider {
	return {
		name: 'mapbox',
		async search(query: string, island: string | null): Promise<PlaceSuggestion[]> {
			const url = new URL(`${ENDPOINT}/${encodeURIComponent(query)}.json`);
			url.searchParams.set('access_token', token);
			// Hard restriction to The Bahamas, plus a bounding box for ranking.
			url.searchParams.set('country', 'bs');
			url.searchParams.set(
				'bbox',
				[
					BAHAMAS_BOUNDS.minLng,
					BAHAMAS_BOUNDS.minLat,
					BAHAMAS_BOUNDS.maxLng,
					BAHAMAS_BOUNDS.maxLat
				].join(',')
			);
			url.searchParams.set('types', 'address,poi,neighborhood,locality,place');
			url.searchParams.set('limit', '8');
			url.searchParams.set('autocomplete', 'true');

			const res = await fetch(url);
			if (!res.ok) throw new Error(`mapbox: ${res.status}`);
			const body = (await res.json()) as { features?: MapboxFeature[] };
			return (body.features ?? [])
				.map((feature) => {
					const [lng, lat] = feature.center ?? [NaN, NaN];
					const label = (feature.place_name ?? feature.text ?? '')
						.replace(/,\s*(The )?Bahamas$/i, '')
						.trim();
					return toSuggestion(label, areaOf(feature), lat, lng, island);
				})
				.filter((s): s is PlaceSuggestion => s !== null);
		}
	};
}
