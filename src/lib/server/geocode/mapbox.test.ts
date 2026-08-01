/**
 * Mapbox v6 response parsing, against a stubbed HTTP layer.
 *
 * This provider cannot be exercised live from CI, so these fixtures stand in
 * for the contract: v6's shape differs from v5's in both the endpoint and the
 * response, and getting the context lookup wrong would silently strip every
 * area and send reports to cluster alone.
 */

import { afterEach, describe, expect, it, vi } from 'vitest';
import { createMapboxProvider } from './mapbox';

const NASSAU_ADDRESS = {
	properties: {
		name: 'Bay Street',
		full_address: 'Bay Street, Nassau, New Providence, The Bahamas',
		place_formatted: 'Nassau, New Providence, The Bahamas',
		coordinates: { latitude: 25.07812345, longitude: -77.33861234 },
		context: {
			street: { name: 'Bay Street' },
			neighborhood: { name: 'Downtown Nassau' },
			place: { name: 'Nassau' },
			country: { name: 'The Bahamas', country_code: 'BS' }
		}
	},
	geometry: { coordinates: [-77.33861234, 25.07812345] }
};

/** A near-miss across the Florida Strait, which country=bs should prevent but must not rely on. */
const MIAMI_ADDRESS = {
	properties: {
		name: 'Bay Street',
		full_address: 'Bay Street, Miami, Florida, United States',
		coordinates: { latitude: 25.7617, longitude: -80.1918 },
		context: { neighborhood: { name: 'Downtown' } }
	}
};

function stubFetch(features: unknown[]): void {
	vi.stubGlobal(
		'fetch',
		vi.fn(async () => new Response(JSON.stringify({ features }), { status: 200 }))
	);
}

afterEach(() => vi.unstubAllGlobals());

describe('mapbox v6 provider', () => {
	it('calls the maintained v6 forward endpoint, not legacy v5', async () => {
		stubFetch([]);
		await createMapboxProvider('pk.test').search('bay street', null);
		const url = new URL(vi.mocked(fetch).mock.calls[0][0] as URL);
		expect(url.pathname).toBe('/search/geocode/v6/forward');
		expect(url.searchParams.get('q')).toBe('bay street');
		expect(url.searchParams.get('country')).toBe('bs');
		expect(url.searchParams.get('autocomplete')).toBe('true');
		// POI was removed from Geocoding; asking for it would be a silent no-op.
		expect(url.searchParams.get('types')).not.toContain('poi');
	});

	it('biases ranking toward the chosen island', async () => {
		// The live failure this guards: "bay street" on New Providence returned
		// nothing, because Eleuthera, Harbour Island and Abaco each have a Bay
		// Street, they filled the provider's result budget, and the island filter
		// then discarded every one. Proximity tells the provider where we care
		// about instead of filtering after the fact.
		stubFetch([]);
		await createMapboxProvider('pk.test').search('bay street', 'New Providence');
		const url = new URL(vi.mocked(fetch).mock.calls[0][0] as URL);
		// Mapbox takes lng,lat — the reverse of how we hold coordinates.
		expect(url.searchParams.get('proximity')).toBe('-77.3504,25.0443');
	});

	it('omits proximity when no island is chosen', async () => {
		stubFetch([]);
		await createMapboxProvider('pk.test').search('bay street', null);
		const url = new URL(vi.mocked(fetch).mock.calls[0][0] as URL);
		expect(url.searchParams.get('proximity')).toBeNull();
	});

	it('asks for more results than it shows, since the island filter culls them', async () => {
		stubFetch([]);
		await createMapboxProvider('pk.test').search('bay street', 'New Providence');
		const url = new URL(vi.mocked(fetch).mock.calls[0][0] as URL);
		expect(Number(url.searchParams.get('limit'))).toBeGreaterThanOrEqual(10);
	});

	it('pulls the neighbourhood out of the nested v6 context', async () => {
		stubFetch([NASSAU_ADDRESS]);
		const [hit] = await createMapboxProvider('pk.test').search('bay street', 'New Providence');
		expect(hit.area).toBe('Downtown Nassau');
		expect(hit.island).toBe('New Providence');
		expect(hit.latitude).toBe(25.07812);
		expect(hit.longitude).toBe(-77.33861);
	});

	it('strips the trailing country from the label', async () => {
		stubFetch([NASSAU_ADDRESS]);
		const [hit] = await createMapboxProvider('pk.test').search('bay street', null);
		expect(hit.label).toBe('Bay Street, Nassau, New Providence');
	});

	it('discards a non-Bahamian result even if the API returns one', async () => {
		stubFetch([MIAMI_ADDRESS, NASSAU_ADDRESS]);
		const hits = await createMapboxProvider('pk.test').search('bay street', null);
		expect(hits).toHaveLength(1);
		expect(hits[0].island).toBe('New Providence');
	});

	it('falls back to the GeoJSON geometry when properties.coordinates is absent', async () => {
		stubFetch([
			{
				properties: { name: 'Bay Street', context: { neighborhood: { name: 'Downtown Nassau' } } },
				geometry: { coordinates: [-77.33861234, 25.07812345] }
			}
		]);
		const [hit] = await createMapboxProvider('pk.test').search('bay street', null);
		expect(hit.latitude).toBe(25.07812);
	});

	it('throws on an API error so the endpoint can fall back to the local list', async () => {
		vi.stubGlobal(
			'fetch',
			vi.fn(async () => new Response('unauthorized', { status: 401 }))
		);
		await expect(createMapboxProvider('pk.bad').search('bay street', null)).rejects.toThrow('401');
	});
});
