import { describe, expect, it } from 'vitest';
import { searchLocalPlaces } from './placeSearch';
import { preciseCoord, roundCoord } from './constants';

describe('searchLocalPlaces', () => {
	it('matches a settlement from a short prefix', () => {
		const hits = searchLocalPlaces('cor', 'New Providence');
		expect(hits.map((h) => h.area)).toContain('Coral Harbour');
	});

	it('ranks an exact name above a merely-containing one', () => {
		const hits = searchLocalPlaces('fox hill', 'New Providence');
		expect(hits[0].area).toBe('Fox Hill');
	});

	it('ignores case and punctuation', () => {
		for (const typed of ['CORAL HARBOUR', 'coral  harbour', 'Coral-Harbour']) {
			expect(searchLocalPlaces(typed, 'New Providence')[0]?.area).toBe('Coral Harbour');
		}
	});

	it('restricts to the chosen island', () => {
		const hits = searchLocalPlaces('a', 'Grand Bahama');
		expect(hits.length).toBeGreaterThan(0);
		expect(hits.every((h) => h.island === 'Grand Bahama')).toBe(true);
	});

	it('names the island in the label when searching across all of them', () => {
		const hits = searchLocalPlaces('coral harbour', null);
		expect(hits[0].label).toBe('Coral Harbour, New Providence');
	});

	it('carries usable coordinates so a pick can pin the report', () => {
		const [hit] = searchLocalPlaces('coral harbour', 'New Providence');
		expect(Number.isFinite(hit.latitude)).toBe(true);
		expect(Number.isFinite(hit.longitude)).toBe(true);
		expect(hit.kind).toBe('local');
	});

	it('returns nothing for a blank or unmatched query', () => {
		expect(searchLocalPlaces('   ', 'New Providence')).toEqual([]);
		expect(searchLocalPlaces('zzzznowhere', 'New Providence')).toEqual([]);
	});
});

describe('coordinate precision', () => {
	it('stores ~1 m and publishes ~11 m', () => {
		// 5 dp kept for storage, 4 dp for anything public.
		expect(preciseCoord(25.0123456)).toBe(25.01235);
		expect(roundCoord(25.0123456)).toBe(25.0123);
	});

	it('publishes coarser than it stores, so the public feed can never be sharper', () => {
		const raw = 25.0456789;
		const stored = preciseCoord(raw);
		const published = roundCoord(stored);
		expect(Math.abs(published - raw)).toBeGreaterThanOrEqual(Math.abs(stored - raw));
	});
});
