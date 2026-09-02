import { areasForIsland, ISLANDS, islandsWithArea, knownArea } from '$lib/constants';
import { getProvider } from '$lib/server/data/provider';
import { readOr } from '$lib/server/resilient';
import { slugify } from '$lib/slug';
import type { EventStatus } from '$lib/types';
import type { PageServerLoad } from './$types';

export interface AreaLink {
	area: string;
	/** Most urgent live event status for the area, if any. */
	status: EventStatus | null;
	totalReports: number;
	/** Unique reporters on the area's most urgent live event. */
	reporters: number;
	lastReportedAt: string | null;
}

/**
 * Directory of every area page: the canonical New Providence list plus any
 * area anywhere that has ever filed a report. Doubles as internal linking
 * so search engines discover the per-area pages.
 */
export const load: PageServerLoad = async () => {
	const provider = await getProvider();
	// Degradable: the curated directory renders from constants alone, so an
	// unreachable database costs the live badges, not the page — flagged via
	// `live` so "All quiet" can't be claimed on missing data.
	const [eventsRead, statsRead] = await Promise.all([
		readOr('listOutageEvents', [], () => provider.listOutageEvents()),
		readOr('getAreaStats', [], () => provider.getAreaStats())
	]);
	const events = eventsRead.value;
	const stats = statsRead.value;

	const statusRank: Record<EventStatus, number> = {
		active: 0,
		monitoring: 1,
		possibly_restored: 2,
		resolved: 3,
		expired: 4
	};

	const byIsland = new Map<string, Map<string, AreaLink>>();
	// Rows are keyed by area slug, so free-text case/punctuation variants
	// collapse into the one row their shared area page serves.
	const entry = (island: string, area: string): AreaLink => {
		let areas = byIsland.get(island);
		if (!areas) byIsland.set(island, (areas = new Map()));
		const key = slugify(area);
		let link = areas.get(key);
		if (!link) {
			areas.set(
				key,
				(link = { area, status: null, totalReports: 0, reporters: 0, lastReportedAt: null })
			);
		}
		return link;
	};

	// Same acceptance rule as the area page loader: curated pairs always
	// list, and a free-text area with real data behind it lists too — its
	// page resolves. Only a name curated for a DIFFERENT island is dropped
	// (legacy rows filed under the wrong island link to a 404).
	const listable = (island: string, area: string) =>
		knownArea(island, area) !== null || islandsWithArea(area).length === 0;
	const displayName = (island: string, area: string) => knownArea(island, area) ?? area;

	// Every curated area on every island gets a row, so Family Island
	// communities are listed and linkable before their first report.
	for (const isl of ISLANDS) {
		for (const area of areasForIsland(isl)) entry(isl, area);
	}
	for (const s of stats) {
		if (!listable(s.island, s.area)) continue;
		entry(s.island, displayName(s.island, s.area)).totalReports += s.totalReports;
	}
	for (const e of events) {
		if (e.status === 'expired') continue;
		if (!listable(e.island, e.area)) continue;
		const link = entry(e.island, displayName(e.island, e.area));
		if (link.status === null || statusRank[e.status] < statusRank[link.status]) {
			link.status = e.status;
			link.reporters = e.uniqueReporterCount;
			link.lastReportedAt = e.lastReportedAt;
		}
	}

	// Islands in canonical order; within each, live areas first, then by
	// report volume, then alphabetically.
	const islands = ISLANDS.filter((i) => byIsland.has(i)).map((island) => ({
		island,
		areas: [...byIsland.get(island)!.values()].sort((a, b) => {
			const ra = a.status === null ? 5 : statusRank[a.status];
			const rb = b.status === null ? 5 : statusRank[b.status];
			if (ra !== rb) return ra - rb;
			if (a.totalReports !== b.totalReports) return b.totalReports - a.totalReports;
			return a.area.localeCompare(b.area);
		})
	}));

	// Both reads feed the rows: events give the live badges, stats give the
	// report volume each island's list is ordered by. Either failing means
	// what is on screen is not the live picture.
	return { islands, live: eventsRead.ok && statsRead.ok, mode: provider.mode };
};
