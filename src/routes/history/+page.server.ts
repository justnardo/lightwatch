import { getProvider } from '$lib/server/data/provider';
import type { PageServerLoad } from './$types';

const PERIODS = [7, 30, 90] as const;

export const load: PageServerLoad = async ({ url, setHeaders }) => {
	const requested = Number(url.searchParams.get('days'));
	const days = (PERIODS as readonly number[]).includes(requested) ? requested : 30;

	const provider = await getProvider();
	const stats = await provider.getHistoryStats(days);

	// Aggregates change slowly — let the CDN absorb repeat views.
	setHeaders({ 'cache-control': 'public, s-maxage=300, stale-while-revalidate=600' });
	return { stats, mode: provider.mode };
};
