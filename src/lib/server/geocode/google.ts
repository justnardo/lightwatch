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

/** Roughly an island's worth of latitude/longitude either side of its centre. */
const ISLAND_HALF_DEG = 0.75;

/**
 * The search rectangle: the chosen island's neighbourhood, clamped so it can
 * never extend past The Bahamas. With no island, the whole country.
 *
 * Clamping is what makes the island box safe to use as a hard restriction —
 * Bimini sits close enough to Florida, and Inagua to Cuba, that an unclamped
 * box around either would reach another country.
 */
function islandRectangle(centre: [number, number] | null): {
	low: { latitude: number; longitude: number };
	high: { latitude: number; longitude: number };
} {
	const clampLat = (v: number) =>
		Math.min(BAHAMAS_BOUNDS.maxLat, Math.max(BAHAMAS_BOUNDS.minLat, v));
	const clampLng = (v: number) =>
		Math.min(BAHAMAS_BOUNDS.maxLng, Math.max(BAHAMAS_BOUNDS.minLng, v));
	if (!centre) {
		return {
			low: { latitude: BAHAMAS_BOUNDS.minLat, longitude: BAHAMAS_BOUNDS.minLng },
			high: { latitude: BAHAMAS_BOUNDS.maxLat, longitude: BAHAMAS_BOUNDS.maxLng }
		};
	}
	const [lat, lng] = centre;
	return {
		low: { latitude: clampLat(lat - ISLAND_HALF_DEG), longitude: clampLng(lng - ISLAND_HALF_DEG) },
		high: { latitude: clampLat(lat + ISLAND_HALF_DEG), longitude: clampLng(lng + ISLAND_HALF_DEG) }
	};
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
					// Naming the island is a ranking signal that costs nothing and,
					// unlike locationBias, cannot widen the candidate pool.
					textQuery: island ? `${query}, ${island}` : query,
					regionCode: 'BS',
					// Always a hard restriction, never a bias. searchText takes one or
					// the other, and locationBias is soft — Google may still return
					// results outside it, and regionCode is a formatting/ranking hint
					// rather than a country filter. Foreign matches would then consume
					// the result budget and be discarded by toSuggestion afterwards,
					// which is exactly the empty-list failure this file is fixing.
					// Scoping the rectangle to the island gives the focus instead, and
					// clamping it to the country box means it can never reach Florida
					// or Cuba however the island sits.
					locationRestriction: { rectangle: islandRectangle(centre) },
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
