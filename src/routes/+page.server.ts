import { getProvider } from '$lib/server/data/provider';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async () => {
	const provider = await getProvider();
	await provider.runMaintenance();
	const [reports, events] = await Promise.all([
		provider.listPublicReports(),
		provider.listOutageEvents()
	]);
	return { reports, events, mode: provider.mode };
};
