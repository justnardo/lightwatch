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

	it('handles the far ends of elongated islands (anchor points)', () => {
		expect(nearestIsland(25.3833, -76.5833), 'Gregory Town').toBe('Eleuthera');
		expect(nearestIsland(24.9014, -76.2014), 'Rock Sound').toBe('Eleuthera');
		expect(nearestIsland(23.582, -75.265), 'Stella Maris').toBe('Long Island');
		expect(nearestIsland(25.141, -78.033), "Nicholl's Town").toBe('Andros');
		expect(nearestIsland(26.874, -77.494), 'Coopers Town').toBe('Abaco');
		expect(nearestIsland(24.171, -76.446), 'Staniel Cay').toBe('Exuma');
	});

	it('still maps the small neighbours of elongated islands to themselves', () => {
		expect(nearestIsland(25.4986, -76.6349), 'Dunmore Town').toBe('Harbour Island');
		expect(nearestIsland(25.5417, -76.7593), 'Spanish Wells').toBe('Spanish Wells');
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
