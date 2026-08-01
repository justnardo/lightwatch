/**
 * Google request shaping, against a stubbed HTTP layer.
 *
 * The thing worth pinning here is that the island focus never comes at the cost
 * of the country restriction. searchText accepts locationBias OR
 * locationRestriction; a bias is soft, and regionCode is a formatting hint
 * rather than a country filter — so biasing instead of restricting would let
 * Florida or Cuban matches consume the result budget and be discarded
 * afterwards, which is the empty-list failure this provider exists to avoid.
 */

import { afterEach, describe, expect, it, vi } from 'vitest';
import { BAHAMAS_BOUNDS } from '$lib/constants';
import { createGoogleProvider } from './google';

function stubFetch(places: unknown[]): void {
	vi.stubGlobal(
		'fetch',
		vi.fn(async () => new Response(JSON.stringify({ places }), { status: 200 }))
	);
}

function sentBody(): Record<string, never> {
	const init = vi.mocked(fetch).mock.calls[0][1] as RequestInit;
	return JSON.parse(init.body as string);
}

afterEach(() => vi.unstubAllGlobals());

describe('google provider request', () => {
	it('always sends a hard restriction, never a soft bias', async () => {
		stubFetch([]);
		await createGoogleProvider('key').search('bay street', 'New Providence');
		const body = sentBody() as Record<string, unknown>;
		expect(body.locationRestriction).toBeDefined();
		expect(body.locationBias).toBeUndefined();
	});

	it('scopes the restriction to the chosen island', async () => {
		stubFetch([]);
		await createGoogleProvider('key').search('bay street', 'New Providence');
		const rect = (sentBody() as never as { locationRestriction: { rectangle: Rect } })
			.locationRestriction.rectangle;
		// Tighter than the whole country, and around Nassau.
		expect(rect.low.latitude).toBeGreaterThan(BAHAMAS_BOUNDS.minLat);
		expect(rect.high.latitude).toBeLessThan(BAHAMAS_BOUNDS.maxLat);
		expect(rect.low.latitude).toBeLessThan(25.0443);
		expect(rect.high.latitude).toBeGreaterThan(25.0443);
	});

	it('never lets an island box reach another country', async () => {
		// Bimini is close to Florida and Inagua to Cuba; clamping to the country
		// box is what keeps a hard island restriction safe.
		for (const island of ['Bimini', 'Inagua', 'Grand Bahama', 'New Providence']) {
			stubFetch([]);
			await createGoogleProvider('key').search('main street', island);
			const rect = (sentBody() as never as { locationRestriction: { rectangle: Rect } })
				.locationRestriction.rectangle;
			expect(rect.low.latitude).toBeGreaterThanOrEqual(BAHAMAS_BOUNDS.minLat);
			expect(rect.low.longitude).toBeGreaterThanOrEqual(BAHAMAS_BOUNDS.minLng);
			expect(rect.high.latitude).toBeLessThanOrEqual(BAHAMAS_BOUNDS.maxLat);
			expect(rect.high.longitude).toBeLessThanOrEqual(BAHAMAS_BOUNDS.maxLng);
			vi.unstubAllGlobals();
		}
	});

	it('falls back to the whole country when no island is chosen', async () => {
		stubFetch([]);
		await createGoogleProvider('key').search('bay street', null);
		const rect = (sentBody() as never as { locationRestriction: { rectangle: Rect } })
			.locationRestriction.rectangle;
		expect(rect.low.latitude).toBe(BAHAMAS_BOUNDS.minLat);
		expect(rect.high.longitude).toBe(BAHAMAS_BOUNDS.maxLng);
	});

	it('names the island in the query as an extra ranking signal', async () => {
		stubFetch([]);
		await createGoogleProvider('key').search('bay street', 'New Providence');
		expect((sentBody() as Record<string, unknown>).textQuery).toBe('bay street, New Providence');
	});

	it('leaves the query alone when no island is chosen', async () => {
		stubFetch([]);
		await createGoogleProvider('key').search('bay street', null);
		expect((sentBody() as Record<string, unknown>).textQuery).toBe('bay street');
	});
});

interface Rect {
	low: { latitude: number; longitude: number };
	high: { latitude: number; longitude: number };
}
