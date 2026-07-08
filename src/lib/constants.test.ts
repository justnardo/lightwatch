import { describe, expect, it } from 'vitest';
import {
	BAHAMAS_BOUNDS,
	ISLAND_COORDS,
	NP_AREAS,
	NP_AREA_COORDS,
	distanceKm,
	knownNPArea,
	nearestIsland,
	nearestNPArea
} from './constants';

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

describe('distanceKm', () => {
	it('is zero for identical points', () => {
		expect(distanceKm(25.0443, -77.3504, 25.0443, -77.3504)).toBe(0);
	});

	it('roughly matches known distances', () => {
		// Downtown Nassau → Cable Beach is about 8 km as the crow flies.
		const km = distanceKm(25.0781, -77.3386, 25.0768, -77.4139);
		expect(km).toBeGreaterThan(6);
		expect(km).toBeLessThan(10);
	});
});

describe('nearestNPArea', () => {
	it('returns each area for its own centroid', () => {
		for (const [area, [lat, lng]] of Object.entries(NP_AREA_COORDS)) {
			const near = nearestNPArea(lat, lng);
			expect(near?.area, area).toBe(area);
			expect(near?.distanceKm, area).toBe(0);
		}
	});

	it('maps a point inside Englerston to Englerston, not Carmichael', () => {
		const near = nearestNPArea(25.056, -77.34);
		expect(near?.area).toBe('Englerston');
		expect(near!.distanceKm).toBeLessThan(1);
	});

	it('covers every suggested NP area, so GPS never auto-fills a neighbour instead', () => {
		for (const area of NP_AREAS) {
			const coords = NP_AREA_COORDS[area];
			expect(coords, `${area} is missing from NP_AREA_COORDS`).toBeDefined();
			const [lat, lng] = coords;
			expect(lat).toBeGreaterThan(BAHAMAS_BOUNDS.minLat);
			expect(lat).toBeLessThan(BAHAMAS_BOUNDS.maxLat);
			expect(lng).toBeGreaterThan(BAHAMAS_BOUNDS.minLng);
			expect(lng).toBeLessThan(BAHAMAS_BOUNDS.maxLng);
		}
	});

	it('maps Paradise Island to itself, not Downtown Nassau', () => {
		const near = nearestNPArea(25.084, -77.318);
		expect(near?.area).toBe('Paradise Island');
	});
});

describe('knownNPArea', () => {
	it('matches case-insensitively and trims', () => {
		expect(knownNPArea('carmichael')).toBe('Carmichael');
		expect(knownNPArea('  FOX HILL ')).toBe('Fox Hill');
	});

	it('returns null for unlisted areas', () => {
		expect(knownNPArea('Somewhere Else')).toBeNull();
		expect(knownNPArea('')).toBeNull();
	});
});
