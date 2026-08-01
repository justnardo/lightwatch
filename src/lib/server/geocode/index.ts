/**
 * Which geocoder is in play, decided by which key is configured.
 *
 * Order matters: an explicitly-configured paid provider always wins over the
 * free shared endpoint, so setting a key is the whole of the upgrade.
 */

import { env } from '$env/dynamic/private';
import type { GeocodeProvider } from './provider';
import { createGoogleProvider } from './google';
import { createMapboxProvider } from './mapbox';
import { createNominatimProvider } from './nominatim';

let cached: GeocodeProvider | null | undefined;

export function getGeocodeProvider(): GeocodeProvider | null {
	if (cached !== undefined) return cached;
	if (env.GEOCODING_DISABLED === '1') {
		// Escape hatch: the built-in settlement list still works, so the form
		// keeps functioning with no outbound address lookups at all.
		cached = null;
	} else if (env.GOOGLE_PLACES_API_KEY) {
		cached = createGoogleProvider(env.GOOGLE_PLACES_API_KEY);
	} else if (env.MAPBOX_TOKEN) {
		cached = createMapboxProvider(env.MAPBOX_TOKEN);
	} else {
		cached = createNominatimProvider();
	}
	return cached;
}

export type { GeocodeProvider } from './provider';
