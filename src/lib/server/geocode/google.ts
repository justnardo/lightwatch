/**
 * Google Places (New) — the best street-level coverage in The Bahamas.
 *
 * Uses Text Search rather than Autocomplete + Place Details on purpose. Text
 * Search returns the coordinate in the same response, so one keystroke burst is
 * one billable call with a predictable price. Autocomplete's session pricing is
 * only cheap when the user actually picks a suggestion — and in this form many
 * won't, because "Use my location" and free text are both deliberately easy
 * outs. Under session pricing those abandoned sessions bill per keystroke,
 * which is the expensive path.
 */

import { BAHAMAS_BOUNDS } from '$lib/constants';
import type { PlaceSuggestion } from '$lib/types';
import { islandCentre, PROVIDER_LIMIT, toSuggestion, type GeocodeProvider } from './provider';

const ENDPOINT = 'https://places.googleapis.com/v1/places:searchText';
const FIELD_MASK =
	'places.displayName,places.formattedAddress,places.location,places.addressComponents';

interface GooglePlace {
	displayName?: { text?: string };
	formattedAddress?: string;
	location?: { latitude?: number; longitude?: number };
	addressComponents?: Array<{ longText?: string; types?: string[] }>;
}

function componentOf(place: GooglePlace, types: string[]): string | null {
	for (const type of types) {
		const hit = place.addressComponents?.find((c) => c.types?.includes(type));
		if (hit?.longText) return hit.longText;
	}
	return null;
}

/**
 * Neighbourhood-level and city-level, kept apart: `locality` is the city, which
 * is too coarse to cluster on, so it ranks behind the nearest curated
 * settlement rather than ahead of it.
 */
function areasOf(place: GooglePlace): { fine: string | null; coarse: string | null } {
	return {
		fine: componentOf(place, ['neighborhood', 'sublocality']),
		coarse: componentOf(place, ['locality', 'administrative_area_level_2'])
	};
}

function labelOf(place: GooglePlace): string {
	const name = place.displayName?.text?.trim();
	const address = place.formattedAddress?.replace(/,\s*(The )?Bahamas$/i, '').trim();
	if (name && address && !address.startsWith(name)) return `${name}, ${address}`;
	return address || name || '';
}

export function createGoogleProvider(apiKey: string): GeocodeProvider {
	return {
		name: 'google',
		async search(query: string, island: string | null): Promise<PlaceSuggestion[]> {
			const centre = islandCentre(island);
			const res = await fetch(ENDPOINT, {
				method: 'POST',
				headers: {
					'content-type': 'application/json',
					'X-Goog-Api-Key': apiKey,
					'X-Goog-FieldMask': FIELD_MASK
				},
				body: JSON.stringify({
					textQuery: query,
					regionCode: 'BS',
					// searchText takes locationBias OR locationRestriction, not both.
					// With an island chosen, biasing toward it matters more than the
					// country rectangle: several islands share street names, and
					// without the bias the wrong island's match fills the result
					// budget and the island filter discards everything. Results are
					// still bounds-checked against The Bahamas in toSuggestion, so
					// dropping the rectangle here doesn't widen what can be returned.
					...(centre
						? {
								locationBias: {
									circle: {
										center: { latitude: centre[0], longitude: centre[1] },
										radius: 50_000
									}
								}
							}
						: {
								locationRestriction: {
									rectangle: {
										low: { latitude: BAHAMAS_BOUNDS.minLat, longitude: BAHAMAS_BOUNDS.minLng },
										high: { latitude: BAHAMAS_BOUNDS.maxLat, longitude: BAHAMAS_BOUNDS.maxLng }
									}
								}
							}),
					maxResultCount: PROVIDER_LIMIT
				})
			});
			if (!res.ok) throw new Error(`google places: ${res.status}`);
			const body = (await res.json()) as { places?: GooglePlace[] };
			return (body.places ?? [])
				.map((place) => {
					const { fine, coarse } = areasOf(place);
					return toSuggestion(
						labelOf(place),
						fine,
						coarse,
						place.location?.latitude ?? NaN,
						place.location?.longitude ?? NaN,
						island
					);
				})
				.filter((s): s is PlaceSuggestion => s !== null);
		}
	};
}
