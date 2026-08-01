import { areasForIsland, ISLANDS } from '$lib/constants';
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
	// Per-area outage pages: every curated island/area pair. Reported areas are
	// no longer merged in separately — an area is only valid if it's on its
	// island's list, so the list already covers them and Google never sees a
	// page for a place that isn't really on that island.
	const paths = new Set<string>(PAGES);
	for (const island of ISLANDS) {
		for (const area of areasForIsland(island)) paths.add(areaPath(island, area));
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
