import { getProvider } from '$lib/server/data/provider';
import { readOr, tryRun } from '$lib/server/resilient';
import type { HistoryStats } from '$lib/types';
import type { PageServerLoad } from './$types';

const PERIODS = [7, 30, 90] as const;

/** All-zero stats for the degraded render — shown only under a "data
 * unavailable" banner, never as a real quiet month. */
function emptyStats(days: number): HistoryStats {
	return {
		periodDays: days,
		totalReports: 0,
		verifiedEvents: 0,
		areasAffected: 0,
		medianOutageHours: null,
		daily: [],
		topAreas: []
	};
}

export const load: PageServerLoad = async ({ url, setHeaders }) => {
	const requested = Number(url.searchParams.get('days'));
	const days = (PERIODS as readonly number[]).includes(requested) ? requested : 30;

	const provider = await getProvider();
	// Demo mode has no scheduler, so expire stale events here or a cold start
	// counts long-quiet outages as still open and caches the wrong trend.
	// Production skips this: pg_cron runs expire_stale_reports every 15 min
	// (see LAUNCH.md), and a DB write on a public GET invites lock contention.
	if (provider.mode === 'demo') {
		await tryRun('runMaintenance', () => provider.runMaintenance());
	}
	const stats = await readOr('getHistoryStats', emptyStats(days), () =>
		provider.getHistoryStats(days)
	);

	// Aggregates change slowly — let the CDN absorb repeat views. But never
	// cache the degraded render: five minutes of zeroed history served to
	// everyone would outlive the database blip that caused it.
	setHeaders(
		stats.ok
			? { 'cache-control': 'public, s-maxage=300, stale-while-revalidate=600' }
			: { 'cache-control': 'no-store' }
	);
	return { stats: stats.value, live: stats.ok, mode: provider.mode };
};
