import { describe, expect, it } from 'vitest';
import { ISLAND_COORDS, nearestIsland } from './constants';

describe('nearestIsland', () => {
	it('maps downtown Nassau to New Providence', () => {
		expect(nearestIsland(25.0781, -77.3386)).toBe('New Providence');
	});

	it('maps Freeport to Grand Bahama', () => {
		expect(nearestIsland(26.5333, -78.7), 'Freeport').toBe('Grand Bahama');
	});

	it('maps George Town to Exuma', () => {
		expect(nearestIsland(23.5064, -75.7599)).toBe('Exuma');
	});

	it('maps Marsh Harbour to Abaco', () => {
		expect(nearestIsland(26.5412, -77.0636)).toBe('Abaco');
	});

	it('returns each island for its own centroid', () => {
		for (const [island, [lat, lng]] of Object.entries(ISLAND_COORDS)) {
			expect(nearestIsland(lat, lng), island).toBe(island);
		}
	});

	it('returns null outside the Bahamas bounding box', () => {
		expect(nearestIsland(25.7617, -80.1918)).toBeNull(); // Miami
		expect(nearestIsland(18.4655, -66.1057)).toBeNull(); // San Juan
		expect(nearestIsland(0, 0)).toBeNull();
	});
});
