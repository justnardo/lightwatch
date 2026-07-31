import { error } from '@sveltejs/kit';
import { NP_AREAS } from '$lib/constants';
import { getProvider } from '$lib/server/data/provider';
import { islandFromSlug, slugify } from '$lib/slug';
import type { PageServerLoad } from './$types';

/**
 * Per-area outage page. A page exists for every canonical New Providence
 * area and for any island/area combination that has ever filed a report —
 * unknown slugs 404 so free-text typos don't mint thin junk pages.
 */
export const load: PageServerLoad = async ({ params }) => {
	const island = islandFromSlug(params.island);
	if (!island) error(404, 'Unknown island');

	const provider = await getProvider();
	const [events, reports, stats] = await Promise.all([
		provider.listOutageEvents(),
		provider.listPublicReports(),
		provider.getAreaStats()
	]);

	const matches = (name: string) => slugify(name) === params.area;
	const area =
		events.find((e) => e.island === island && matches(e.area))?.area ??
		stats.find((s) => s.island === island && matches(s.area))?.area ??
		reports.find((r) => r.island === island && matches(r.area))?.area ??
		(island === 'New Providence' ? NP_AREAS.find(matches) : undefined);
	if (!area) error(404, 'No reports for this area');

	// Lifecycle order — the most urgent event becomes the page's status card.
	const statusRank = { active: 0, monitoring: 1, possibly_restored: 2, resolved: 3, expired: 4 };
	const areaEvents = events
		.filter((e) => e.island === island && e.area === area && e.status !== 'expired')
		.sort((a, b) => statusRank[a.status] - statusRank[b.status]);

	const areaReports = reports
		.filter((r) => r.island === island && r.area === area)
		.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
		.slice(0, 12);

	return {
		island,
		area,
		events: areaEvents,
		reports: areaReports,
		stat: stats.find((s) => s.island === island && s.area === area) ?? null,
		mode: provider.mode
	};
};
