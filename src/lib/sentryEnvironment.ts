/**
 * Which deployment an error came from.
 *
 * Neither Sentry.init call used to set `environment`, so the SDK fell back to
 * its "production" default everywhere — a local dev server and the live site
 * were indistinguishable in the issue stream, and so is every Vercel preview
 * deployment. Preview errors are real bugs worth catching before merge, but
 * they should not sit in the same list as errors real users are hitting.
 *
 * Vercel sets VERCEL_ENV to "production", "preview", or "development" on every
 * deployment. On the client that value has to arrive PUBLIC_-prefixed to be
 * readable, which Vercel exposes automatically for SvelteKit when "Auto-expose
 * System Environment Variables" is on; if it is ever missing we fall back to
 * the old behaviour rather than mislabelling anything.
 */
export function resolveEnvironment(vercelEnv: string | undefined, isDev: boolean): string {
	if (vercelEnv) return vercelEnv;
	return isDev ? 'development' : 'production';
}
