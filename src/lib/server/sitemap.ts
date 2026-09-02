/**
 * Which URLs the sitemap offers Google.
 *
 * Search Console (2026-08-20) reported 96 pages indexed and 131 not, and the
 * dominant reason was "Discovered - currently not indexed" on 126 URLs, with
 * "Crawled - currently not indexed" at zero. That distinction is the whole
 * point of this file: Google had not *fetched* those pages and judged them
 * thin, it had declined to spend crawl budget on them at all. Nearly every one
 * is a per-area outage page, and 213 of the 222 URLs we were submitting were
 * per-area pages — the overwhelming majority of them with no reports ever
 * filed, rendering an identical "No active outages reported" template.
 *
 * Asking a young, low-authority domain to crawl 213 near-identical URLs
 * spends its crawl allowance on pages that say nothing. So an area earns a
 * sitemap entry once something has actually been reported there.
 *
 * This deliberately does NOT deindex anything. Dropping a URL from the sitemap
 * is a statement about crawl priority, not a removal request: every area page
 * stays reachable from the /outage directory (which links all of them) and
 * stays indexable, so the pages Google has already indexed — including small
 * settlements like Grand Cay and Hooper's Bay that are earning clicks with
 * little or no report history — keep their place.
 */
import { areasForIsland, ISLANDS } from '$lib/constants';
import { areaPath } from '$lib/slug';
import type { ReportedArea } from '$lib/types';

/**
 * Public, indexable routes. Admin and API routes are deliberately absent
 * (robots.txt also disallows them).
 */
export const STATIC_PAGES = [
	'/',
	'/report',
	'/outage',
	'/dashboard',
	'/history',
	'/faq',
	'/about',
	'/contact',
	'/privacy'
];

/**
 * Static pages, plus the curated areas that have report history.
 *
 * `reportedAreas` must come from a complete read of the record — the
 * provider's listReportedAreas(), which groups in Postgres and is not row
 * capped. It must NOT be derived from getAreaStats(): that read takes 2000
 * raw report rows with no ordering, so once the archive outgrows the cap the
 * rows it returns are an arbitrary subset, and any area whose reports fell
 * outside it would be dropped here despite having history. Withholding a page
 * that has something to say is the exact failure this file exists to avoid,
 * and it would happen silently, growing worse as the site succeeds.
 *
 * `areasAreLive` must be the `ok` flag from that read. With the database down
 * we cannot tell an area with history from one without, and a sitemap that
 * had silently dropped every area page would read to Google as the whole
 * section being retired — so a failed read falls back to listing them all,
 * which is exactly the behaviour this file replaced.
 */
export function sitemapPaths(reportedAreas: ReportedArea[], areasAreLive: boolean): string[] {
	const paths = new Set<string>(STATIC_PAGES);

	// Match on the slug, not the stored name: area names are community-typed
	// free text and vary in case and punctuation between rows.
	const reported = new Set(reportedAreas.map((a) => areaPath(a.island, a.area)));

	for (const island of ISLANDS) {
		for (const area of areasForIsland(island)) {
			const path = areaPath(island, area);
			if (areasAreLive && !reported.has(path)) continue;
			paths.add(path);
		}
	}
	return [...paths];
}
