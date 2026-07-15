import { getProvider } from '$lib/server/data/provider';
import type { PageServerLoad } from './$types';

const PERIODS = [7, 30, 90] as const;

export const load: PageServerLoad = async ({ url, setHeaders }) => {
	const requested = Number(url.searchParams.get('days'));
	const days = (PERIODS as readonly number[]).includes(requested) ? requested : 30;

	const provider = await getProvider();
	// Demo mode has no scheduler, so expire stale events here or a cold start
	// counts long-quiet outages as still open and caches the wrong trend.
	// Production skips this: pg_cron runs expire_stale_reports every 15 min
	// (see LAUNCH.md), and a DB write on a public GET invites lock contention.
	if (provider.mode === 'demo') {
		await provider.runMaintenance();
	}
	const stats = await provider.getHistoryStats(days);

	// Aggregates change slowly — let the CDN absorb repeat views.
	setHeaders({ 'cache-control': 'public, s-maxage=300, stale-while-revalidate=600' });
	return { stats, mode: provider.mode };
};
