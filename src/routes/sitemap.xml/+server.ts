import type { RequestHandler } from './$types';

// Public, indexable routes. Admin and API routes are deliberately absent
// (robots.txt also disallows them).
const PAGES = ['/', '/report', '/dashboard', '/history', '/faq', '/about', '/contact', '/privacy'];

export const GET: RequestHandler = ({ url }) => {
	const body =
		'<?xml version="1.0" encoding="UTF-8"?>\n' +
		'<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n' +
		PAGES.map((p) => `\t<url><loc>${url.origin}${p}</loc></url>`).join('\n') +
		'\n</urlset>\n';
	return new Response(body, {
		headers: {
			'content-type': 'application/xml',
			'cache-control': 'public, max-age=3600'
		}
	});
};
