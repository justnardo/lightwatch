import { dev } from '$app/environment';
import { env } from '$env/dynamic/private';
import { env as publicEnv } from '$env/dynamic/public';
import { shareCardFor } from '$lib/shareCard';
import type { LayoutServerLoad } from './$types';

export const load: LayoutServerLoad = ({ url, request }) => {
	const supabaseConfigured = Boolean(
		publicEnv.PUBLIC_SUPABASE_URL && env.SUPABASE_SERVICE_ROLE_KEY
	);
	// A deployed (non-dev) build running without Supabase is silently serving
	// the built-in demo/sample data as if it were real. Surface that loudly so
	// a misconfigured production deploy can never masquerade as live.
	// `origin` powers absolute Open Graph URLs so shared links preview correctly
	// on any domain (vercel.app or the custom domain) with no hardcoding.
	// `shareCard` picks the card shape that survives this crawler's crop — see
	// src/lib/shareCard.ts. Chosen here, while the request is in hand, so that
	// both cards stay static files. hooks.server.ts sets Vary: User-Agent so a
	// cache can't serve one crawler's HTML to another.
	return {
		demoInProd: !supabaseConfigured && !dev,
		origin: url.origin,
		shareCard: shareCardFor(request.headers.get('user-agent'))
	};
};
