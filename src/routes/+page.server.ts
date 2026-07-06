import { getProvider } from '$lib/server/data/provider';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async () => {
	const provider = await getProvider();
	await provider.runMaintenance();
	const [reports, events, notices] = await Promise.all([
		provider.listPublicReports(),
		provider.listOutageEvents(),
		provider.listActiveNotices()
	]);
	return { reports, events, notices, mode: provider.mode };
};
