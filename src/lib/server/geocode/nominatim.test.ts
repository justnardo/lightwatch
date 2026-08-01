/**
 * Provider parsing, against a stubbed HTTP layer.
 *
 * The outbound call can't be made from CI, and shouldn't be — hitting a shared
 * public endpoint from a test suite is exactly the abuse its usage policy warns
 * about. What matters here is what we do with a response: pull out the
 * neighbourhood, keep the coordinate, and refuse anything that isn't in The
 * Bahamas even if the provider hands it to us.
 */

import { afterEach, describe, expect, it, vi } from 'vitest';
import { createNominatimProvider } from './nominatim';

const NASSAU_ROW = {
	lat: '25.07812345',
	lon: '-77.33861234',
	display_name: 'Bay Street, Downtown Nassau, New Providence, The Bahamas',
	address: { road: 'Bay Street', suburb: 'Downtown Nassau', country: 'The Bahamas' }
};

// A geocoder can and does return near-misses across the Florida Strait.
const MIAMI_ROW = {
	lat: '25.7617',
	lon: '-80.1918',
	display_name: 'Bay Street, Miami, Florida, United States',
	address: { road: 'Bay Street', suburb: 'Downtown', country: 'United States' }
};

function stubFetch(rows: unknown[]): void {
	vi.stubGlobal(
		'fetch',
		vi.fn(async () => new Response(JSON.stringify(rows), { status: 200 }))
	);
}

afterEach(() => vi.unstubAllGlobals());

describe('nominatim provider', () => {
	it('maps a Bahamian result to a suggestion', async () => {
		stubFetch([NASSAU_ROW]);
		const [hit] = await createNominatimProvider().search('bay street', 'New Providence');
		expect(hit.area).toBe('Downtown Nassau');
		expect(hit.island).toBe('New Providence');
		expect(hit.kind).toBe('street');
		// Coordinates kept to ~1 m, not the provider's full float.
		expect(hit.latitude).toBe(25.07812);
		expect(hit.longitude).toBe(-77.33861);
	});

	it('drops a non-Bahamian result even when the provider returns it', async () => {
		stubFetch([MIAMI_ROW, NASSAU_ROW]);
		const hits = await createNominatimProvider().search('bay street', null);
		expect(hits).toHaveLength(1);
		expect(hits[0].island).toBe('New Providence');
	});

	it('asks the API to restrict to The Bahamas in the first place', async () => {
		stubFetch([]);
		await createNominatimProvider().search('bay street', null);
		const url = new URL(vi.mocked(fetch).mock.calls[0][0] as URL);
		expect(url.searchParams.get('countrycodes')).toBe('bs');
		expect(url.searchParams.get('addressdetails')).toBe('1');
	});

	it('trims the postal chain down to something readable', async () => {
		stubFetch([NASSAU_ROW]);
		const [hit] = await createNominatimProvider().search('bay street', null);
		expect(hit.label).toBe('Bay Street, Downtown Nassau, New Providence');
	});

	it('surfaces a provider failure rather than returning silent nonsense', async () => {
		vi.stubGlobal(
			'fetch',
			vi.fn(async () => new Response('rate limited', { status: 429 }))
		);
		// The endpoint catches this and falls back to the local list; the provider
		// itself must not pretend the lookup succeeded.
		await expect(createNominatimProvider().search('bay street', null)).rejects.toThrow('429');
	});
});
