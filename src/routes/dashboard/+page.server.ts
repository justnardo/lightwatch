import { getProvider } from '$lib/server/data/provider';
import { readOr, tryRun } from '$lib/server/resilient';
import type { PageServerLoad } from './$types';

/** Community dashboard. Degrades like the homepage: an unreachable database
 * renders the page flagged not-live instead of a 500 — and never lets empty
 * arrays masquerade as "no reports". */
export const load: PageServerLoad = async () => {
	const provider = await getProvider();
	await tryRun('runMaintenance', () => provider.runMaintenance());
	const [reports, events, areaStats] = await Promise.all([
		readOr('listPublicReports', [], () => provider.listPublicReports()),
		readOr('listOutageEvents', [], () => provider.listOutageEvents()),
		readOr('getAreaStats', [], () => provider.getAreaStats())
	]);
	return {
		reports: reports.value,
		events: events.value,
		areaStats: areaStats.value,
		live: reports.ok && events.ok && areaStats.ok,
		mode: provider.mode
	};
};
