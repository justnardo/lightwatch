import { beforeEach, describe, expect, it, vi } from 'vitest';
import { areasForIsland, ISLANDS } from '$lib/constants';
import { slugify } from '$lib/slug';
import type { AreaStat } from '$lib/types';

const getAreaStats = vi.fn<() => Promise<AreaStat[]>>();

vi.mock('$lib/server/data/provider', () => ({
	getProvider: async () => ({
		mode: 'demo' as const,
		listOutageEvents: async () => [],
		listPublicReports: async () => [],
		getAreaStats
	})
}));

const { load } = await import('./+page.server');

// Derived from the real curated lists so the test can't drift from constants.ts.
const island = ISLANDS[0];
const [area, otherArea] = areasForIsland(island);
const otherIsland = ISLANDS[1];

function stat(partial: Partial<AreaStat> & { island: string; area: string }): AreaStat {
	return {
		totalReports: 0,
		activeReports: 0,
		resolvedReports: 0,
		applianceDamageReports: 0,
		lastReportedAt: null,
		...partial
	};
}

/** Run the loader for an island/area the way SvelteKit would. */
async function loadArea(islandName: string, areaName: string) {
	const params = { island: slugify(islandName), area: slugify(areaName) };
	return (await (load as (e: { params: typeof params }) => Promise<{ stat: AreaStat | null }>)({
		params
	})) as { stat: AreaStat | null };
}

beforeEach(() => {
	getAreaStats.mockReset();
});

describe('per-area stat panel', () => {
	it('sums every variant spelling behind the one area page', async () => {
		// Area names are community-typed free text, so getAreaStats — which
		// groups by the exact stored string — hands the page several rows that
		// all slugify to its slug. It must report their sum, not one of them.
		getAreaStats.mockResolvedValue([
			stat({
				island,
				area,
				totalReports: 7,
				activeReports: 2,
				resolvedReports: 4,
				applianceDamageReports: 1,
				lastReportedAt: '2026-08-01T10:00:00.000Z'
			}),
			stat({
				island,
				area: area.toLowerCase(),
				totalReports: 5,
				activeReports: 1,
				resolvedReports: 3,
				applianceDamageReports: 2,
				lastReportedAt: '2026-08-09T18:30:00.000Z'
			})
		]);

		const { stat: summed } = await loadArea(island, area);

		expect(summed).toEqual({
			island,
			area,
			totalReports: 12,
			activeReports: 3,
			resolvedReports: 7,
			applianceDamageReports: 3,
			// The most recent across the variants, not the first row's.
			lastReportedAt: '2026-08-09T18:30:00.000Z'
		});
	});

	it('takes the latest lastReportedAt even when an older row sorts first', async () => {
		getAreaStats.mockResolvedValue([
			stat({ island, area, totalReports: 1, lastReportedAt: '2026-08-09T18:30:00.000Z' }),
			stat({ island, area: area.toUpperCase(), totalReports: 1, lastReportedAt: null }),
			stat({
				island,
				area: area.toLowerCase(),
				totalReports: 1,
				lastReportedAt: '2026-07-02T09:00:00.000Z'
			})
		]);

		const { stat: summed } = await loadArea(island, area);

		expect(summed?.lastReportedAt).toBe('2026-08-09T18:30:00.000Z');
		expect(summed?.totalReports).toBe(3);
	});

	it('sums only the rows belonging to this island and area', async () => {
		getAreaStats.mockResolvedValue([
			stat({ island, area, totalReports: 4 }),
			stat({ island, area: otherArea, totalReports: 100 }),
			// Same area name filed under a different island — a different page.
			stat({ island: otherIsland, area, totalReports: 100 })
		]);

		const { stat: summed } = await loadArea(island, area);

		expect(summed?.totalReports).toBe(4);
	});

	it('reports a lone row unchanged', async () => {
		getAreaStats.mockResolvedValue([
			stat({
				island,
				area,
				totalReports: 3,
				activeReports: 1,
				lastReportedAt: '2026-08-01T10:00:00.000Z'
			})
		]);

		const { stat: summed } = await loadArea(island, area);

		expect(summed).toEqual({
			island,
			area,
			totalReports: 3,
			activeReports: 1,
			resolvedReports: 0,
			applianceDamageReports: 0,
			lastReportedAt: '2026-08-01T10:00:00.000Z'
		});
	});

	it('stays null for an area with no stat rows, so the panel hides', async () => {
		// A zero-filled row would render "0 / 0 / 0" all-time totals on an area
		// that has simply never been reported.
		getAreaStats.mockResolvedValue([stat({ island, area: otherArea, totalReports: 9 })]);

		const { stat: summed } = await loadArea(island, area);

		expect(summed).toBeNull();
	});
});
