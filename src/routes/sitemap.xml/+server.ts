import { NP_AREAS } from '$lib/constants';
import { getProvider } from '$lib/server/data/provider';
import { areaPath } from '$lib/slug';
import type { RequestHandler } from './$types';

// Public, indexable routes. Admin and API routes are deliberately absent
// (robots.txt also disallows them).
const PAGES = [
	'/',
	'/report',
	'/outage',
	'/dashboard',
	'/history',
	'/faq',
	'/about',
	'/contact',
	'/privacy'
];

export const GET: RequestHandler = async ({ url }) => {
	// Per-area outage pages: the canonical New Providence list plus any area
	// that has ever reported. A data hiccup degrades to the static list
	// rather than failing the whole sitemap.
	const paths = new Set<string>(PAGES);
	for (const area of NP_AREAS) paths.add(areaPath('New Providence', area));
	try {
		const provider = await getProvider();
		for (const stat of await provider.getAreaStats()) {
			paths.add(areaPath(stat.island, stat.area));
		}
	} catch {
		// static pages still ship
	}

	const body =
		'<?xml version="1.0" encoding="UTF-8"?>\n' +
		'<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n' +
		[...paths].map((p) => `\t<url><loc>${url.origin}${p}</loc></url>`).join('\n') +
		'\n</urlset>\n';
	return new Response(body, {
		headers: {
			'content-type': 'application/xml',
			'cache-control': 'public, max-age=3600'
		}
	});
};
