import { dev } from '$app/environment';
import { env } from '$env/dynamic/private';
import { env as publicEnv } from '$env/dynamic/public';
import type { LayoutServerLoad } from './$types';

export const load: LayoutServerLoad = () => {
	const supabaseConfigured = Boolean(
		publicEnv.PUBLIC_SUPABASE_URL && env.SUPABASE_SERVICE_ROLE_KEY
	);
	// A deployed (non-dev) build running without Supabase is silently serving
	// the built-in demo/sample data as if it were real. Surface that loudly so
	// a misconfigured production deploy can never masquerade as live.
	return { demoInProd: !supabaseConfigured && !dev };
};
