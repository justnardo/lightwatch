import { redirect } from '@sveltejs/kit';
import { isAdmin } from '$lib/server/adminAuth';
import { getProvider } from '$lib/server/data/provider';
import type { PageServerLoad } from './$types';

const PERIODS = [7, 30, 90] as const;

/** Print-ready outage summary for stakeholders. Admin-only. */
export const load: PageServerLoad = async ({ url, cookies }) => {
	if (!isAdmin(cookies)) redirect(303, '/admin');

	const requested = Number(url.searchParams.get('days'));
	const days = (PERIODS as readonly number[]).includes(requested) ? requested : 30;

	const provider = await getProvider();
	if (provider.mode === 'demo') await provider.runMaintenance();
	const [stats, analytics] = await Promise.all([
		provider.getHistoryStats(days),
		provider.getAdminAnalytics(days)
	]);
	return { stats, analytics, mode: provider.mode, generatedAt: new Date().toISOString() };
};
