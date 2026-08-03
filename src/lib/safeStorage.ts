/**
 * Safe Web Storage access.
 *
 * Safari throws SecurityError (DOMException 18) on *any* localStorage access
 * when site data is blocked — Private Browsing, "Block all cookies", or some
 * ITP configurations. Reading the property itself can throw, not just
 * getItem/setItem, so every access goes through here.
 *
 * Storage in this app is a convenience only: the install-banner snooze, the
 * "you already confirmed this" badge, and the locally-followed area list. All
 * of them degrade fine without it — but an uncaught throw during layout
 * hydration takes the whole page down, which is what a Nassau Safari user hit
 * on /history (Sentry JAVASCRIPT-SVELTEKIT-D).
 */

type StorageKind = 'local' | 'session';

function store(kind: StorageKind): Storage | null {
	try {
		return kind === 'local' ? window.localStorage : window.sessionStorage;
	} catch {
		// Property access itself throws when site data is blocked.
		return null;
	}
}

/** Read a raw string, or null when storage is unavailable/blocked. */
export function readItem(key: string, kind: StorageKind = 'local'): string | null {
	try {
		return store(kind)?.getItem(key) ?? null;
	} catch {
		return null;
	}
}

/** Write a raw string. Returns false when storage is unavailable or full. */
export function writeItem(key: string, value: string, kind: StorageKind = 'local'): boolean {
	try {
		const s = store(kind);
		if (!s) return false;
		s.setItem(key, value);
		return true;
	} catch {
		// SecurityError (blocked) or QuotaExceededError (full/private mode).
		return false;
	}
}

/** Read and JSON-parse a value, falling back on missing/blocked/corrupt data. */
export function readJson<T>(key: string, fallback: T, kind: StorageKind = 'local'): T {
	const raw = readItem(key, kind);
	if (raw === null) return fallback;
	try {
		return JSON.parse(raw) as T;
	} catch {
		return fallback;
	}
}

/** JSON-serialise and write a value. Returns false when it couldn't be stored. */
export function writeJson(key: string, value: unknown, kind: StorageKind = 'local'): boolean {
	try {
		return writeItem(key, JSON.stringify(value), kind);
	} catch {
		return false;
	}
}
