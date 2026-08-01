import { error } from '@sveltejs/kit';
import { areasForIsland } from '$lib/constants';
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

	// Only curated areas of THIS island resolve. Legacy rows filed under the
	// wrong island before areas were validated (a Nassau hotel under Grand
	// Bahama) therefore 404 instead of minting a page for a place that isn't
	// there.
	const area = areasForIsland(island).find((name) => slugify(name) === params.area);
	if (!area) error(404, 'Unknown area for this island');

	const provider = await getProvider();
	const [events, reports, stats] = await Promise.all([
		provider.listOutageEvents(),
		provider.listPublicReports(),
		provider.getAreaStats()
	]);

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
