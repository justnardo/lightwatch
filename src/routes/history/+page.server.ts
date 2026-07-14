import { getProvider } from '$lib/server/data/provider';
import type { PageServerLoad } from './$types';

const PERIODS = [7, 30, 90] as const;

export const load: PageServerLoad = async ({ url, setHeaders }) => {
	const requested = Number(url.searchParams.get('days'));
	const days = (PERIODS as readonly number[]).includes(requested) ? requested : 30;

	const provider = await getProvider();
	// Same pass the map/dashboard run: without it, a cold start could count
	// long-quiet events as still open and cache the wrong trend for 5 min.
	await provider.runMaintenance();
	const stats = await provider.getHistoryStats(days);

	// Aggregates change slowly — let the CDN absorb repeat views.
	setHeaders({ 'cache-control': 'public, s-maxage=300, stale-while-revalidate=600' });
	return { stats, mode: provider.mode };
};
