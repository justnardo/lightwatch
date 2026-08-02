import { describe, expect, it } from 'vitest';
import {
	BAHAMAS_BOUNDS,
	ISLAND_AREAS,
	ISLAND_COORDS,
	ISLANDS,
	NP_AREAS,
	NP_AREA_COORDS,
	VERIFY_THRESHOLD,
	areaCoords,
	areasForIsland,
	coordsMatchIsland,
	distanceKm,
	eventStatusMeta,
	fallbackCoords,
	islandsWithArea,
	knownArea,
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

describe('ISLAND_AREAS integrity', () => {
	// The load-bearing test for the whole area dataset: if a settlement's
	// coordinates were mistyped, its own island stops being the nearest one.
	it('places every area on the island that lists it', () => {
		for (const [island, areas] of Object.entries(ISLAND_AREAS)) {
			for (const [area, [lat, lng]] of Object.entries(areas)) {
				expect(nearestIsland(lat, lng), `${area} should sit on ${island}`).toBe(island);
			}
		}
	});

	it('gives every island a coordinate and at least one area', () => {
		for (const island of ISLANDS) {
			expect(ISLAND_COORDS[island], `${island} has no centroid`).toBeDefined();
			expect(areasForIsland(island).length, `${island} has no areas`).toBeGreaterThan(0);
		}
	});

	it('keeps every area inside the Bahamas bounding box', () => {
		for (const areas of Object.values(ISLAND_AREAS)) {
			for (const [area, [lat, lng]] of Object.entries(areas)) {
				expect(lat, area).toBeGreaterThanOrEqual(BAHAMAS_BOUNDS.minLat);
				expect(lat, area).toBeLessThanOrEqual(BAHAMAS_BOUNDS.maxLat);
				expect(lng, area).toBeGreaterThanOrEqual(BAHAMAS_BOUNDS.minLng);
				expect(lng, area).toBeLessThanOrEqual(BAHAMAS_BOUNDS.maxLng);
			}
		}
	});
});

describe('knownArea / islandsWithArea', () => {
	it('resolves an area only on its own island', () => {
		expect(knownArea('New Providence', 'cable beach')).toBe('Cable Beach');
		expect(knownArea('Grand Bahama', 'Cable Beach')).toBeNull();
		expect(knownArea('Grand Bahama', 'freeport')).toBe('Freeport');
		expect(knownArea('New Providence', 'Freeport')).toBeNull();
	});

	it('rejects a place that is on no island at all', () => {
		expect(knownArea('Grand Bahama', 'Grand Hyatt')).toBeNull();
		expect(islandsWithArea('Grand Hyatt')).toEqual([]);
	});

	it('names the right island for a misfiled area', () => {
		expect(islandsWithArea('Cable Beach')).toEqual(['New Providence']);
		expect(islandsWithArea('Freeport')).toEqual(['Grand Bahama']);
	});

	it('handles a name shared by two islands', () => {
		// Both Exuma and Grand Bahama have a Williams Town — the island
		// disambiguates, which is exactly why lookups are never area-only.
		expect(islandsWithArea('Williams Town').length).toBeGreaterThan(1);
		expect(knownArea('Exuma', 'Williams Town')).toBe('Williams Town');
		expect(knownArea('Andros', 'Williams Town')).toBeNull();
	});
});

describe('coordsMatchIsland', () => {
	it('accepts coordinates on the stated island', () => {
		expect(coordsMatchIsland('New Providence', 25.0781, -77.3386)).toBe(true);
		expect(coordsMatchIsland('Grand Bahama', 26.5333, -78.6959)).toBe(true);
	});

	it('rejects a Nassau fix claiming to be Grand Bahama, and the reverse', () => {
		expect(coordsMatchIsland('Grand Bahama', 25.0781, -77.3386)).toBe(false);
		expect(coordsMatchIsland('New Providence', 26.5333, -78.6959)).toBe(false);
	});

	it('rejects an unknown island', () => {
		expect(coordsMatchIsland('Atlantis', 25.0781, -77.3386)).toBe(false);
	});
});

describe('fallbackCoords', () => {
	it('uses the area centroid for a valid island/area pair', () => {
		expect(fallbackCoords('Grand Bahama', 'Freeport')).toEqual(areaCoords('Grand Bahama', 'Freeport'));
	});

	it('always lands on the island it was asked for', () => {
		for (const island of ISLANDS) {
			for (const area of areasForIsland(island)) {
				const coords = fallbackCoords(island, area);
				expect(coords, `${area}, ${island}`).not.toBeNull();
				expect(nearestIsland(coords![0], coords![1]), `${area}, ${island}`).toBe(island);
			}
		}
	});
});

describe('eventStatusMeta', () => {
	it('never announces "Multiple Reports" for a lone reporter', () => {
		// The launch-day case: one person files, the cluster sits below the
		// verify threshold, and the badge must not imply corroboration.
		expect(eventStatusMeta('monitoring', 1).label).toBe('1 Report');
		expect(eventStatusMeta('monitoring', 0).label).toBe('1 Report');
	});

	it('says "Multiple Reports" once a second person corroborates', () => {
		expect(eventStatusMeta('monitoring', 2).label).toBe('Multiple Reports');
		expect(eventStatusMeta('monitoring', VERIFY_THRESHOLD - 1).label).toBe('Multiple Reports');
	});

	it('leaves every other status alone, whatever the count', () => {
		expect(eventStatusMeta('active', 1).label).toBe('Verified Outage');
		expect(eventStatusMeta('active', VERIFY_THRESHOLD).label).toBe('Verified Outage');
		expect(eventStatusMeta('possibly_restored', 1).label).toBe('Possibly Restored');
		expect(eventStatusMeta('resolved', 1).label).toBe('Resolved');
		expect(eventStatusMeta('expired', 1).label).toBe('Expired');
	});

	it('keeps the colour of the underlying status', () => {
		expect(eventStatusMeta('monitoring', 1).color).toBe(eventStatusMeta('monitoring', 5).color);
	});
});
