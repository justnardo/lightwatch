import { getProvider } from '$lib/server/data/provider';
import { readOr, tryRun } from '$lib/server/resilient';
import type { PageServerLoad } from './$types';

/**
 * Live map data. Every read degrades rather than throwing: when the database
 * is unreachable the visitor still gets the page, explicitly labelled as not
 * live (`live: false`) so an empty map can never be mistaken for "all clear".
 */
export const load: PageServerLoad = async () => {
	const provider = await getProvider();
	// Best-effort: pg_cron runs the same maintenance every 15 minutes, so a
	// failure here costs nothing but must not cost the visitor the map.
	await tryRun('runMaintenance', () => provider.runMaintenance());

	const [reports, events, notices] = await Promise.all([
		readOr('listPublicReports', [], () => provider.listPublicReports()),
		readOr('listOutageEvents', [], () => provider.listOutageEvents()),
		readOr('listActiveNotices', [], () => provider.listActiveNotices())
	]);

	return {
		reports: reports.value,
		events: events.value,
		notices: notices.value,
		// Reports and events are the map itself; notices are decoration, so a
		// failed ticker doesn't make the outage data untrustworthy.
		live: reports.ok && events.ok,
		mode: provider.mode
	};
};
