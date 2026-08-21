/**
 * Client error monitoring. Activates only when PUBLIC_SENTRY_DSN is set;
 * otherwise inert. Captures unhandled client-side errors in production.
 *
 * Also recovers from stale-chunk errors — see src/lib/staleChunk.ts. This file
 * covers the navigation path, where SvelteKit hands the error to handleError;
 * listenForStaleChunks covers the preloads that never reach it.
 */
import * as Sentry from '@sentry/sveltekit';
import { dev } from '$app/environment';
import { env } from '$env/dynamic/public';
import type { HandleClientError } from '@sveltejs/kit';
import { resolveEnvironment } from '$lib/sentryEnvironment';
import { isReloading, listenForStaleChunks, recoverFromStaleChunk } from '$lib/staleChunk';

// Registered before Sentry.init so recovery is in place even when monitoring
// is switched off — a user on a stale build should get the reload either way.
listenForStaleChunks();

if (env.PUBLIC_SENTRY_DSN) {
	Sentry.init({
		dsn: env.PUBLIC_SENTRY_DSN,
		environment: resolveEnvironment(env.PUBLIC_VERCEL_ENV, dev),
		tracesSampleRate: 0.1,
		// A stale chunk we reloaded through is recovered, not an incident, and
		// Sentry's own global handlers would otherwise report it as an unhandled
		// crash. Everything raised during the teardown goes with it — the page is
		// already being replaced.
		beforeSend: (event) => (isReloading() ? null : event)
	});
}

// @sentry/sveltekit publishes a single set of types (the server ones) but
// resolves to its client build in the browser via the `browser` export
// condition — so the function here really is the client handler, and takes a
// NavigationEvent rather than the RequestEvent the shipped types describe.
const reportError = Sentry.handleErrorWithSentry() as unknown as HandleClientError;

export const handleError: HandleClientError = (input) => {
	if (recoverFromStaleChunk(input.error)) return;
	// Anything else — including a stale-chunk error that reloading didn't fix —
	// still goes to Sentry, so a real broken build isn't silently retried away.
	return reportError(input);
};
