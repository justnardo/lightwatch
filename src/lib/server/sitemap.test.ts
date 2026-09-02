import { describe, expect, it } from 'vitest';
import { areasForIsland, ISLANDS } from '$lib/constants';
import { areaPath } from '$lib/slug';
import type { ReportedArea } from '$lib/types';
import { sitemapPaths, STATIC_PAGES } from './sitemap';

// Derived from the real curated lists so the test can't drift from constants.ts.
const island = ISLANDS[0];
const [areaA, areaB] = areasForIsland(island);

function reported(island: string, area: string): ReportedArea {
	return { island, area };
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
		const paths = sitemapPaths([reported(island, areaA)], true);
		expect(paths).toContain(areaPath(island, areaA));
		expect(paths).not.toContain(areaPath(island, areaB));
	});

	it('matches free-text area names by slug, not by exact string', () => {
		// Community-typed rows vary in case and punctuation between submissions.
		const paths = sitemapPaths([reported(island, areaA.toLowerCase())], true);
		expect(paths).toContain(areaPath(island, areaA));
	});

	it('offers an area named more than once only once', () => {
		// The grouped read returns one row per area, but nothing in the type
		// stops a caller passing duplicates, and a repeated <loc> is invalid.
		const paths = sitemapPaths([reported(island, areaA), reported(island, areaA)], true);
		expect(paths.filter((p) => p === areaPath(island, areaA))).toHaveLength(1);
	});

	it('ignores reported places that are not curated areas of that island', () => {
		const paths = sitemapPaths([reported(island, 'Somewhere Invented')], true);
		expect(paths).toEqual(STATIC_PAGES);
	});

	it('falls back to every curated area when the read failed', () => {
		// A sitemap that had dropped every area page would read as the section
		// being retired, so a database wobble must not prune anything.
		const paths = sitemapPaths([], false);
		for (const path of everyAreaPath()) expect(paths).toContain(path);
	});

	it('prunes hard enough to matter', () => {
		const before = sitemapPaths([], false).length;
		const after = sitemapPaths([reported(island, areaA)], true).length;
		expect(before).toBeGreaterThan(200);
		expect(after).toBe(STATIC_PAGES.length + 1);
	});
});
