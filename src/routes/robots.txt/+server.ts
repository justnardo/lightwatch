import type { RequestHandler } from './$types';

// Served dynamically so the Sitemap line carries the deployed origin
// (vercel.app or the custom domain) with no hardcoding.
export const GET: RequestHandler = ({ url }) => {
	const body = [
		'User-agent: *',
		'Disallow: /admin',
		'Disallow: /api/',
		'',
		`Sitemap: ${url.origin}/sitemap.xml`,
		''
	].join('\n');
	return new Response(body, {
		headers: {
			'content-type': 'text/plain',
			'cache-control': 'public, max-age=3600'
		}
	});
};
