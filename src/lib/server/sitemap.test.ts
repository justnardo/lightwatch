import { describe, expect, it } from 'vitest';
import { areasForIsland, ISLANDS } from '$lib/constants';
import { areaPath } from '$lib/slug';
import type { AreaStat } from '$lib/types';
import { sitemapPaths, STATIC_PAGES } from './sitemap';

// Derived from the real curated lists so the test can't drift from constants.ts.
const island = ISLANDS[0];
const [areaA, areaB] = areasForIsland(island);

function stat(partial: Partial<AreaStat> & { island: string; area: string }): AreaStat {
	return {
		totalReports: 1,
		activeReports: 0,
		resolvedReports: 0,
		applianceDamageReports: 0,
		lastReportedAt: null,
		...partial
	};
}

/** Every curated island/area pair — what the sitemap listed before pruning. */
function everyAreaPath(): string[] {
	return ISLANDS.flatMap((i) => areasForIsland(i).map((a) => areaPath(i, a)));
}

describe('sitemapPaths', () => {
	it('always offers the static pages', () => {
		const paths = sitemapPaths([], true);
		for (const page of STATIC_PAGES) expect(paths).toContain(page);
	});

	it('offers only the areas something has been reported in', () => {
		const paths = sitemapPaths([stat({ island, area: areaA, totalReports: 3 })], true);
		expect(paths).toContain(areaPath(island, areaA));
		expect(paths).not.toContain(areaPath(island, areaB));
	});

	it('leaves out an area whose stat row has no reports behind it', () => {
		const paths = sitemapPaths([stat({ island, area: areaA, totalReports: 0 })], true);
		expect(paths).not.toContain(areaPath(island, areaA));
	});

	it('matches free-text area names by slug, not by exact string', () => {
		// Community-typed rows vary in case and punctuation between submissions.
		const paths = sitemapPaths([stat({ island, area: areaA.toLowerCase(), totalReports: 2 })], true);
		expect(paths).toContain(areaPath(island, areaA));
	});

	it('ignores stats for places that are not curated areas of that island', () => {
		const paths = sitemapPaths([stat({ island, area: 'Somewhere Invented', totalReports: 9 })], true);
		expect(paths).toEqual(STATIC_PAGES);
	});

	it('falls back to every curated area when the stats read failed', () => {
		// A sitemap that had dropped every area page would read as the section
		// being retired, so a database wobble must not prune anything.
		const paths = sitemapPaths([], false);
		for (const path of everyAreaPath()) expect(paths).toContain(path);
	});

	it('prunes hard enough to matter', () => {
		const before = sitemapPaths([], false).length;
		const after = sitemapPaths([stat({ island, area: areaA, totalReports: 4 })], true).length;
		expect(before).toBeGreaterThan(200);
		expect(after).toBe(STATIC_PAGES.length + 1);
	});
});
