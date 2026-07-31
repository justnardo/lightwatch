import { ISLANDS, NP_AREAS } from '$lib/constants';
import { getProvider } from '$lib/server/data/provider';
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
	const [events, stats] = await Promise.all([
		provider.listOutageEvents(),
		provider.getAreaStats()
	]);

	const statusRank: Record<EventStatus, number> = {
		active: 0,
		monitoring: 1,
		possibly_restored: 2,
		resolved: 3,
		expired: 4
	};

	const byIsland = new Map<string, Map<string, AreaLink>>();
	const entry = (island: string, area: string): AreaLink => {
		let areas = byIsland.get(island);
		if (!areas) byIsland.set(island, (areas = new Map()));
		let link = areas.get(area);
		if (!link) {
			areas.set(
				area,
				(link = { area, status: null, totalReports: 0, reporters: 0, lastReportedAt: null })
			);
		}
		return link;
	};

	for (const area of NP_AREAS) entry('New Providence', area);
	for (const s of stats) entry(s.island, s.area).totalReports = s.totalReports;
	for (const e of events) {
		if (e.status === 'expired') continue;
		const link = entry(e.island, e.area);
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

	return { islands, mode: provider.mode };
};
