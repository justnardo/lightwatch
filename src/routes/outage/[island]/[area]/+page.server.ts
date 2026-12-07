import { error } from '@sveltejs/kit';
import { areasForIsland, islandsWithArea } from '$lib/constants';
import { getProvider } from '$lib/server/data/provider';
import { readOr } from '$lib/server/resilient';
import { islandFromSlug, slugify } from '$lib/slug';
import type { AreaStat } from '$lib/types';
import type { PageServerLoad } from './$types';

/** The later of two nullable ISO timestamps; null only when both are null. */
function laterOf(a: string | null, b: string | null): string | null {
	if (a === null) return b;
	if (b === null) return a;
	return new Date(b).getTime() > new Date(a).getTime() ? b : a;
}

/**
 * Collapse every stat row behind one area page into a single row.
 *
 * `getAreaStats` groups by the exact stored (island, area) string, and area
 * names are community-typed free text — "Pinewood Gardens", "pinewood
 * gardens" and "Pinewood Gdns" are three rows that share one page. Taking
 * whichever row came first showed the page a fraction of its own history;
 * the /outage directory has always summed the variants, and this is the same
 * arithmetic for the page they link to.
 *
 * Returns null for an area with no rows at all, so the page can tell "no
 * reports ever filed" (panel hidden) from "all-time totals are zero".
 */
function sumStats(rows: AreaStat[], island: string, area: string): AreaStat | null {
	if (rows.length === 0) return null;
	// Seeded with the resolved display name rather than reduced from rows[0],
	// so the total isn't labelled with whichever variant spelling sorted first.
	return rows.reduce<AreaStat>(
		(sum, row) => ({
			island,
			area,
			totalReports: sum.totalReports + row.totalReports,
			activeReports: sum.activeReports + row.activeReports,
			resolvedReports: sum.resolvedReports + row.resolvedReports,
			applianceDamageReports: sum.applianceDamageReports + row.applianceDamageReports,
			lastReportedAt: laterOf(sum.lastReportedAt, row.lastReportedAt)
		}),
		{
			island,
			area,
			totalReports: 0,
			activeReports: 0,
			resolvedReports: 0,
			applianceDamageReports: 0,
			lastReportedAt: null
		}
	);
}

/**
 * Per-area outage page. A page exists for every curated area and for any
 * island/area combination that has actually filed a report — unknown slugs
 * 404 so free-text typos don't mint thin junk pages.
 */
export const load: PageServerLoad = async ({ params }) => {
	const island = islandFromSlug(params.island);
	if (!island) error(404, 'Unknown island');

	const provider = await getProvider();
	const [eventsRead, reportsRead, statsRead] = await Promise.all([
		readOr('listOutageEvents', [], () => provider.listOutageEvents()),
		readOr('listPublicReports', [], () => provider.listPublicReports()),
		readOr('getAreaStats', [], () => provider.getAreaStats())
	]);
	const events = eventsRead.value;
	const reports = reportsRead.value;
	const stats = statsRead.value;
	// The stats read counts as well: an all-time stat row is one of the three
	// things that can resolve a free-text area below, so with it down we
	// cannot tell a real area from a junk slug — and this flag is what turns
	// that into a 503 rather than a 404 telling search engines the page is
	// gone. It also guards the counts card against showing a partial total.
	const live = eventsRead.ok && reportsRead.ok && statsRead.ok;

	// Everything filed for this island whose area collapses to the requested
	// slug. Free-text area names can vary in case/punctuation between rows, so
	// rows are matched by slug rather than by exact string.
	const inArea = <T extends { island: string; area: string }>(rows: T[]) =>
		rows.filter((r) => r.island === island && slugify(r.area) === params.area);

	// Curated areas of THIS island always resolve. Free-text areas are accepted
	// at submit (the curated list will never cover every settlement in The
	// Bahamas), so any name with real data behind it — an event, a report or an
	// all-time stat row — earns a page too; every place that links here
	// (homepage cards, map popups, push notifications) mints links from that
	// same data. A name curated for a DIFFERENT island still 404s: those are
	// legacy rows filed under the wrong island before areas were validated (a
	// Nassau hotel under Grand Bahama), and a page would put the place where it
	// isn't.
	const area =
		areasForIsland(island).find((name) => slugify(name) === params.area) ??
		[...inArea(events), ...inArea(reports), ...inArea(stats)]
			.map((row) => row.area)
			.find((name) => islandsWithArea(name).length === 0);
	// A free-text area resolves from filed data, so with the database down we
	// can't tell a real area from a junk slug — say "temporarily unavailable",
	// not 404, which search engines would treat as the page being gone.
	if (!area && !live) error(503, 'Live outage data is temporarily unavailable');
	if (!area) error(404, 'Unknown area for this island');

	// Lifecycle order — the most urgent event becomes the page's status card.
	const statusRank = { active: 0, monitoring: 1, possibly_restored: 2, resolved: 3, expired: 4 };
	const areaEvents = inArea(events)
		.filter((e) => e.status !== 'expired')
		.sort((a, b) => statusRank[a.status] - statusRank[b.status]);

	const areaReports = inArea(reports)
		.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
		.slice(0, 12);

	return {
		island,
		area,
		events: areaEvents,
		reports: areaReports,
		stat: sumStats(inArea(stats), island, area),
		live,
		mode: provider.mode
	};
};
