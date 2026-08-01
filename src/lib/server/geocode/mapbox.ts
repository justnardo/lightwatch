/**
 * Mapbox Geocoding v6 — 100k free requests a month, which at this app's volume
 * is effectively free.
 *
 * v6 rather than v5 on purpose: v5 is in legacy status, and POI data has been
 * removed from it, so a search for a landmark ("Super Value Cable Beach") that
 * a reporter would plausibly type returns nothing there. v6 is the maintained
 * endpoint and has better address coverage.
 *
 * Licensing note worth keeping in view: Mapbox's cheap "temporary geocoding"
 * tier does not permit storing the results, and this app stores the coordinate
 * on the report. Storing pushes you to permanent geocoding, which has no free
 * tier. Coordinates the device measured itself (the "Use my location" path)
 * carry no such restriction — only the ones that come back from here do.
 */

import { BAHAMAS_BOUNDS } from '$lib/constants';
import type { PlaceSuggestion } from '$lib/types';
import { islandCentre, PROVIDER_LIMIT, toSuggestion, type GeocodeProvider } from './provider';

const ENDPOINT = 'https://api.mapbox.com/search/geocode/v6/forward';

interface MapboxV6Feature {
	properties?: {
		name?: string;
		full_address?: string;
		place_formatted?: string;
		coordinates?: { latitude?: number; longitude?: number };
		context?: Record<string, { name?: string }>;
	};
	geometry?: { coordinates?: [number, number] };
}

/**
 * v6 nests each administrative level under `properties.context`, keyed by name.
 * `place` is the city — too coarse to cluster on in Nassau — so it's returned
 * separately as the last-resort hint rather than mixed in with the rest.
 */
function areasOf(feature: MapboxV6Feature): { fine: string | null; coarse: string | null } {
	const context = feature.properties?.context ?? {};
	return {
		fine: context.neighborhood?.name ?? context.locality?.name ?? null,
		coarse: context.place?.name ?? null
	};
}

/**
 * `full_address` is the complete line; `place_formatted` is everything after
 * the name, so it needs the name prepended. Either way the trailing country is
 * noise in a Bahamas-only picker.
 */
function labelOf(feature: MapboxV6Feature): string {
	const props = feature.properties ?? {};
	const label =
		props.full_address ??
		(props.name && props.place_formatted
			? `${props.name}, ${props.place_formatted}`
			: (props.name ?? props.place_formatted ?? ''));
	return label.replace(/,\s*(The )?Bahamas$/i, '').trim();
}

export function createMapboxProvider(token: string): GeocodeProvider {
	return {
		name: 'mapbox',
		async search(query: string, island: string | null): Promise<PlaceSuggestion[]> {
			const url = new URL(ENDPOINT);
			url.searchParams.set('q', query);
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
			url.searchParams.set('types', 'address,street,neighborhood,locality,place');
			url.searchParams.set('autocomplete', 'true');
			url.searchParams.set('limit', String(PROVIDER_LIMIT));
			// Rank toward the island the reporter picked. Without this, "bay
			// street" on New Providence came back empty: Eleuthera, Harbour Island
			// and Abaco each have one, they filled the result budget, and the
			// island filter then dropped all of them.
			const centre = islandCentre(island);
			if (centre) url.searchParams.set('proximity', `${centre[1]},${centre[0]}`);

			const res = await fetch(url);
			if (!res.ok) throw new Error(`mapbox: ${res.status}`);
			const body = (await res.json()) as { features?: MapboxV6Feature[] };
			return (body.features ?? [])
				.map((feature) => {
					// v6 gives the coordinate twice; properties.coordinates is the
					// documented one, geometry is the GeoJSON envelope.
					const lat =
						feature.properties?.coordinates?.latitude ?? feature.geometry?.coordinates?.[1] ?? NaN;
					const lng =
						feature.properties?.coordinates?.longitude ?? feature.geometry?.coordinates?.[0] ?? NaN;
					const { fine, coarse } = areasOf(feature);
					return toSuggestion(labelOf(feature), fine, coarse, lat, lng, island);
				})
				.filter((s): s is PlaceSuggestion => s !== null);
		}
	};
}
