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
		cached = null;
	} else if (env.GOOGLE_PLACES_API_KEY) {
		cached = createGoogleProvider(env.GOOGLE_PLACES_API_KEY);
	} else if (env.MAPBOX_TOKEN) {
		cached = createMapboxProvider(env.MAPBOX_TOKEN);
	} else if (env.GEOCODING_PROVIDER === 'nominatim') {
		// Opt-in only. OpenStreetMap's public instance asks for no more than one
		// request a second and no per-keystroke autocomplete, and this app is
		// serverless — instances don't share a counter, so no in-process limiter
		// can honestly promise a global rate. Pointing an unattended deployment
		// at a free community service by default is the wrong side of that
		// bargain, so it takes a deliberate flag (and, at any real volume, a
		// self-hosted instance).
		cached = createNominatimProvider();
	} else {
		// No provider configured. The form is fully usable: the ~250 built-in
		// settlements are matched on the device, and "Use my location" still
		// pins accurately. Only street-level search is absent.
		cached = null;
	}
	return cached;
}

export type { GeocodeProvider } from './provider';
