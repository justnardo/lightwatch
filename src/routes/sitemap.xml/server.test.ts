/**
 * The sitemap route must decide what to withhold from Google using the
 * complete report record, not a page of it.
 *
 * The regression this guards against shipped in #42 and was live: the route
 * fed sitemapPaths the output of getAreaStats(), which reads raw `reports`
 * with `.limit(2000)` and no ordering or server-side grouping. Reports are
 * never hard-deleted — expiry only changes status — so the archive grows past
 * that cap, and beyond it the rows returned are an arbitrary subset. A read
 * that succeeded was treated as complete, so an area whose reports all fell
 * outside the subset was pruned from the sitemap despite having history:
 * exactly the pages #42 exists to expose, silently un-exposed, and more of
 * them the more the site is used.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { areasForIsland, ISLANDS } from '$lib/constants';
import { areaPath } from '$lib/slug';
import type { DataProvider } from '$lib/server/data/provider';
import type { AreaStat, ReportedArea } from '$lib/types';

const captureException = vi.hoisted(() => vi.fn());
vi.mock('@sentry/sveltekit', () => ({ captureException }));

const provider = vi.hoisted(() => ({ current: null as unknown }));
vi.mock('$lib/server/data/provider', () => ({
	getProvider: async () => provider.current
}));

const { GET } = await import('./+server');

const island = ISLANDS[0];
const [busyArea, quietArea] = areasForIsland(island);

/** The cap in SupabaseProvider.getAreaStats — the boundary under test. */
const STATS_ROW_CAP = 2000;

/**
 * A report archive that has outgrown the cap. `quietArea` has genuine history
 * — one report — but it sits past row 2000, where the capped read cannot see
 * it. This is the ordinary shape of a maturing deployment: a few dense areas
 * accumulate reports for months while a small settlement reports once.
 */
function archive(): Array<{ island: string; area: string }> {
	const rows = Array.from({ length: 2400 }, () => ({ island, area: busyArea }));
	rows.push({ island, area: quietArea });
	return rows;
}

/** What getAreaStats() returns: the first page of raw rows, aggregated. */
function cappedStats(rows: Array<{ island: string; area: string }>): AreaStat[] {
	const byArea = new Map<string, AreaStat>();
	for (const r of rows.slice(0, STATS_ROW_CAP)) {
		const key = `${r.island}|${r.area}`;
		const stat = byArea.get(key) ?? {
			island: r.island,
			area: r.area,
			totalReports: 0,
			activeReports: 0,
			resolvedReports: 0,
			applianceDamageReports: 0,
			lastReportedAt: null
		};
		stat.totalReports += 1;
		byArea.set(key, stat);
	}
	return [...byArea.values()];
}

/** What listReportedAreas() returns: grouped in Postgres, so uncapped. */
function groupedAreas(rows: Array<{ island: string; area: string }>): ReportedArea[] {
	const seen = new Map<string, ReportedArea>();
	for (const r of rows) seen.set(`${r.island}|${r.area}`, { island: r.island, area: r.area });
	return [...seen.values()];
}

function fakeProvider(over: Partial<DataProvider>): DataProvider {
	const rows = archive();
	return {
		getAreaStats: async () => cappedStats(rows),
		listReportedAreas: async () => groupedAreas(rows),
		...over
	} as DataProvider;
}

async function sitemapBody(p: DataProvider): Promise<string> {
	provider.current = p;
	const response = await GET({
		url: new URL('https://www.lightwatch242.com/sitemap.xml')
	} as Parameters<typeof GET>[0]);
	return await response.text();
}

function loc(path: string): string {
	return `<loc>https://www.lightwatch242.com${path}</loc>`;
}

beforeEach(() => {
	captureException.mockClear();
	vi.spyOn(console, 'error').mockImplementation(() => {});
});

describe('GET /sitemap.xml', () => {
	it('offers an area whose reports fall outside the capped stats read', async () => {
		// The bug, stated as the test: with more reports than getAreaStats can
		// return, this area is invisible to the old source but has history.
		const rows = archive();
		expect(rows.length).toBeGreaterThan(STATS_ROW_CAP);
		expect(cappedStats(rows).some((s) => s.area === quietArea)).toBe(false);

		const body = await sitemapBody(fakeProvider({}));

		expect(body).toContain(loc(areaPath(island, quietArea)));
		expect(body).toContain(loc(areaPath(island, busyArea)));
	});

	it('reads the complete list, never the capped stats', async () => {
		const getAreaStats = vi.fn(async () => [] as AreaStat[]);
		const body = await sitemapBody(fakeProvider({ getAreaStats }));

		expect(getAreaStats).not.toHaveBeenCalled();
		expect(body).toContain(loc(areaPath(island, quietArea)));
	});

	it('still prunes the areas with no history at all', async () => {
		// Completeness must not turn into listing everything again — the whole
		// point of #42 is spending a young domain's crawl budget on pages that
		// have something to say.
		const [, , unreportedArea] = areasForIsland(island);
		const body = await sitemapBody(fakeProvider({}));

		expect(body).not.toContain(loc(areaPath(island, unreportedArea)));
		expect(body).toContain(loc('/report'));
	});

	it('falls back to every curated area when the read fails', async () => {
		const body = await sitemapBody(
			fakeProvider({
				listReportedAreas: async () => {
					throw new Error('reported_areas: <!DOCTYPE html>');
				}
			})
		);

		for (const area of areasForIsland(island)) {
			expect(body).toContain(loc(areaPath(island, area)));
		}
		// Degrading must never hide the failure.
		expect(captureException).toHaveBeenCalledOnce();
	});
});
