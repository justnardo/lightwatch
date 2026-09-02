import { getProvider } from '$lib/server/data/provider';
import { readOr } from '$lib/server/resilient';
import { sitemapPaths } from '$lib/server/sitemap';
import type { ReportedArea } from '$lib/types';
import type { RequestHandler } from './$types';

export const GET: RequestHandler = async ({ url }) => {
	const provider = await getProvider();
	// Complete by construction, not merely successful: listReportedAreas groups
	// in Postgres and is not row capped, so pruning cannot mistake "outside the
	// page I read" for "no history". getAreaStats is the wrong source here — it
	// caps at 2000 raw rows.
	//
	// Degradable: a read that throws falls back to listing every curated area
	// rather than emptying the sitemap. See sitemapPaths.
	const areas = await readOr<ReportedArea[]>('sitemap:listReportedAreas', [], () =>
		provider.listReportedAreas()
	);

	const body =
		'<?xml version="1.0" encoding="UTF-8"?>\n' +
		'<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n' +
		sitemapPaths(areas.value, areas.ok)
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
