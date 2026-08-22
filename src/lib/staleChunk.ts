/**
 * Stale-chunk recovery.
 *
 * Every deploy renames the hashed asset files, so a browser that already had
 * the site open fails to import the old filename the next time it needs one.
 * A single reload picks up the new build.
 *
 * That failure reaches us by two different routes, and they need separate
 * entry points:
 *
 *  1. During a navigation — SvelteKit routes it to `handleError` in
 *     hooks.client.ts.
 *  2. Outside a navigation — SvelteKit preloads route modules on hover and on
 *     viewport entry, and Vite preloads CSS the same way. Nothing awaits those
 *     imports, so a stale chunk there never touches `handleError`; it surfaces
 *     as a bare unhandled rejection and the user is left on a dead page with
 *     no recovery attempted. That is Sentry LIGHTWATCH242-C (recurring as
 *     recently as 2026-08-20, on iOS Safari) and LIGHTWATCH242-1.
 *
 * Both routes funnel into `recoverFromStaleChunk`, so the once-a-minute
 * cooldown is shared: however many chunks fail, the page reloads at most once
 * per minute.
 */
import { readItem, writeItem } from '$lib/safeStorage';

/** Asset-load failures that a fresh page load resolves. */
const STALE_CHUNK =
	/failed to fetch dynamically imported module|importing a module script failed|error loading dynamically imported module|unable to preload css|failed to load module script/i;

const RELOAD_KEY = 'lw-chunk-reload';
/** Don't reload more than once a minute, however many chunks fail. */
const RELOAD_COOLDOWN_MS = 60_000;

let reloading = false;

/**
 * True once a stale-chunk reload is in flight. The page is being replaced, so
 * anything that breaks on the way out is a consequence of the teardown rather
 * than an incident worth reporting — hooks.client.ts drops Sentry events while
 * this is set.
 */
export function isReloading(): boolean {
	return reloading;
}

export function isStaleChunkError(error: unknown): boolean {
	const message = error instanceof Error ? error.message : String(error ?? '');
	return STALE_CHUNK.test(message);
}

/**
 * Reload once to pick up the current build. Returns true when the reload was
 * triggered and the caller should treat the error as recovered; false when the
 * error is not a stale chunk, or when reloading isn't safe and it should be
 * reported instead.
 */
export function recoverFromStaleChunk(error: unknown): boolean {
	if (!isStaleChunkError(error)) return false;

	const last = Number(readItem(RELOAD_KEY, 'session')) || 0;
	if (Date.now() - last <= RELOAD_COOLDOWN_MS) return false;

	// writeItem gates the reload: if storage is blocked it returns false and we
	// report instead, because without a persisted timestamp a genuinely broken
	// asset would reload forever.
	if (!writeItem(RELOAD_KEY, String(Date.now()), 'session')) return false;

	reloading = true;
	location.reload();
	return true;
}

/**
 * Catch the stale chunks that never reach `handleError`. Registered from
 * hooks.client.ts, which runs before the app mounts.
 *
 * `vite:preloadError` is Vite's own hook for a failed module/CSS preload and is
 * cancelable — preventing the default stops Vite rethrowing. `unhandledrejection`
 * is the backstop for the rejections that get past it.
 */
export function listenForStaleChunks(): void {
	window.addEventListener('vite:preloadError', (event) => {
		if (recoverFromStaleChunk((event as Event & { payload?: unknown }).payload)) {
			event.preventDefault();
		}
	});

	window.addEventListener('unhandledrejection', (event) => {
		if (recoverFromStaleChunk(event.reason)) {
			event.preventDefault();
		}
	});
}
