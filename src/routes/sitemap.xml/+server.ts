import { getProvider } from '$lib/server/data/provider';
import { readOr } from '$lib/server/resilient';
import { sitemapPaths } from '$lib/server/sitemap';
import type { AreaStat } from '$lib/types';
import type { RequestHandler } from './$types';

export const GET: RequestHandler = async ({ url }) => {
	const provider = await getProvider();
	// Degradable: a stats read that throws falls back to listing every curated
	// area rather than emptying the sitemap. See sitemapPaths.
	const stats = await readOr<AreaStat[]>('sitemap:getAreaStats', [], () =>
		provider.getAreaStats()
	);

	const body =
		'<?xml version="1.0" encoding="UTF-8"?>\n' +
		'<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n' +
		sitemapPaths(stats.value, stats.ok)
			.map((p) => `\t<url><loc>${url.origin}${p}</loc></url>`)
			.join('\n') +
		'\n</urlset>\n';
	return new Response(body, {
		headers: {
			'content-type': 'application/xml',
			'cache-control': 'public, max-age=3600'
		}
	});
};
