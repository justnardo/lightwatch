/**
 * Client error monitoring. Activates only when PUBLIC_SENTRY_DSN is set;
 * otherwise inert. Captures unhandled client-side errors in production.
 *
 * Also recovers from stale-chunk errors: every deploy renames the hashed
 * asset files, so anyone who already had the site open fails to import the
 * old filename on their next navigation. One reload picks up the new build.
 */
import * as Sentry from '@sentry/sveltekit';
import { env } from '$env/dynamic/public';
import type { HandleClientError } from '@sveltejs/kit';
import { readItem, writeItem } from '$lib/safeStorage';

if (env.PUBLIC_SENTRY_DSN) {
	Sentry.init({
		dsn: env.PUBLIC_SENTRY_DSN,
		tracesSampleRate: 0.1
	});
}

// @sentry/sveltekit publishes a single set of types (the server ones) but
// resolves to its client build in the browser via the `browser` export
// condition — so the function here really is the client handler, and takes a
// NavigationEvent rather than the RequestEvent the shipped types describe.
const reportError = Sentry.handleErrorWithSentry() as unknown as HandleClientError;

/** Asset-load failures that a fresh page load resolves. */
const STALE_CHUNK = /failed to fetch dynamically imported module|importing a module script failed|error loading dynamically imported module|unable to preload css|failed to load module script/i;

const RELOAD_KEY = 'lw-chunk-reload';
/** Don't reload more than once a minute, however many chunks fail. */
const RELOAD_COOLDOWN_MS = 60_000;

function isStaleChunkError(error: unknown): boolean {
	const message = error instanceof Error ? error.message : String(error ?? '');
	return STALE_CHUNK.test(message);
}

export const handleError: HandleClientError = (input) => {
	const last = Number(readItem(RELOAD_KEY, 'session') ?? 0);
	if (isStaleChunkError(input.error) && Date.now() - last > RELOAD_COOLDOWN_MS) {
		// writeItem gates the reload: if storage is blocked it returns false and
		// we report instead, because without a persisted timestamp a genuinely
		// broken asset would reload forever.
		if (writeItem(RELOAD_KEY, String(Date.now()), 'session')) {
			location.reload();
			return;
		}
	}
	// Anything else — including a stale-chunk error that reloading didn't fix —
	// still goes to Sentry, so a real broken build isn't silently retried away.
	return reportError(input);
};
