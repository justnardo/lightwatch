/**
 * The Bahamas restriction is the whole point of this layer: a reporter must not
 * be able to file a Bahamian outage against a similarly-named street in Florida
 * just because a geocoder ranked it first.
 */

import { describe, expect, it } from 'vitest';
import { inBahamas, toSuggestion } from './provider';

// Miami — close enough to The Bahamas to be a realistic wrong answer.
const MIAMI: [number, number] = [25.7617, -80.1918];
const NASSAU: [number, number] = [25.0343, -77.3963];
const FREEPORT: [number, number] = [26.5333, -78.7];

describe('inBahamas', () => {
	it('accepts Bahamian coordinates', () => {
		expect(inBahamas(...NASSAU)).toBe(true);
		expect(inBahamas(...FREEPORT)).toBe(true);
	});

	it('rejects nearby Florida and anything non-finite', () => {
		expect(inBahamas(...MIAMI)).toBe(false);
		expect(inBahamas(NaN, NaN)).toBe(false);
	});
});

describe('toSuggestion', () => {
	it('drops a result outside The Bahamas however well it matches', () => {
		expect(toSuggestion('Coral Way, Miami', 'Coral Gables', ...MIAMI, null)).toBeNull();
	});

	it('drops a result on an island other than the one being filtered for', () => {
		expect(toSuggestion('Freeport', 'Freeport', ...FREEPORT, 'New Providence')).toBeNull();
	});

	it('keeps a result on the island being filtered for', () => {
		const s = toSuggestion('Bay Street', 'Downtown Nassau', ...NASSAU, 'New Providence');
		expect(s?.island).toBe('New Providence');
		expect(s?.area).toBe('Downtown Nassau');
		expect(s?.kind).toBe('street');
	});

	it('derives the island from coordinates, not from the caller', () => {
		const s = toSuggestion('Bay Street', 'Downtown Nassau', ...NASSAU, null);
		expect(s?.island).toBe('New Providence');
	});

	it('falls back to the nearest known settlement when the provider gives no area', () => {
		// Clustering needs a grouping key; a street with no neighbourhood field
		// must not produce a report that clusters alone.
		const s = toSuggestion('Some Lane', null, ...NASSAU, null);
		expect(s).not.toBeNull();
		expect(s!.area.length).toBeGreaterThan(0);
	});

	it("stores coordinates at ~1 m, not the provider's full float", () => {
		const s = toSuggestion('Bay Street', 'Downtown Nassau', 25.03431119, -77.39634447, null);
		expect(s?.latitude).toBe(25.03431);
		expect(s?.longitude).toBe(-77.39634);
	});
});
