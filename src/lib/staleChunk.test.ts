import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * The two failure routes these cover are the ones Sentry actually recorded:
 * an error raised during navigation (handled since #36) and a preload
 * rejection raised outside one (LIGHTWATCH242-C, which #36 missed because
 * SvelteKit's handleError never sees it).
 */

type Listener = (event: { preventDefault: () => void; [key: string]: unknown }) => void;

interface Harness {
	listeners: Record<string, Listener[]>;
	reload: ReturnType<typeof vi.fn>;
	stored: Map<string, string>;
}

function setup({ storage = 'working' }: { storage?: 'working' | 'blocked' } = {}): Harness {
	const stored = new Map<string, string>();
	const listeners: Record<string, Listener[]> = {};

	const boom = () => {
		throw new DOMException('The operation is insecure.', 'SecurityError');
	};
	const session =
		storage === 'blocked'
			? ({ getItem: boom, setItem: boom } as unknown as Storage)
			: ({
					getItem: (k: string) => stored.get(k) ?? null,
					setItem: (k: string, v: string) => void stored.set(k, v)
				} as unknown as Storage);

	vi.stubGlobal('window', {
		sessionStorage: session,
		localStorage: session,
		addEventListener: (type: string, fn: Listener) => void (listeners[type] ??= []).push(fn)
	});
	const reload = vi.fn();
	vi.stubGlobal('location', { reload });

	return { listeners, reload, stored };
}

/** Fresh module per test — the reload flag and cooldown are module state. */
async function load() {
	vi.resetModules();
	return import('./staleChunk');
}

function fakeEvent(extra: Record<string, unknown> = {}) {
	return { preventDefault: vi.fn(), ...extra };
}

const STALE = new Error('Importing a module script failed.');

afterEach(() => {
	vi.unstubAllGlobals();
	vi.useRealTimers();
});

describe('isStaleChunkError', () => {
	beforeEach(() => setup());

	it('matches every asset-load failure seen in Sentry', async () => {
		const { isStaleChunkError } = await load();
		for (const message of [
			'Importing a module script failed.',
			'Failed to fetch dynamically imported module: https://www.lightwatch242.com/_app/immutable/nodes/2.js',
			'error loading dynamically imported module',
			'Unable to preload CSS for https://www.lightwatch242.com/_app/immutable/assets/leaflet.css',
			'Failed to load module script'
		]) {
			expect(isStaleChunkError(new Error(message))).toBe(true);
		}
	});

	it('leaves unrelated errors alone', async () => {
		const { isStaleChunkError } = await load();
		expect(isStaleChunkError(new TypeError('x is not a function'))).toBe(false);
		expect(isStaleChunkError(undefined)).toBe(false);
		expect(isStaleChunkError('some string')).toBe(false);
	});
});

describe('recoverFromStaleChunk', () => {
	it('reloads once and flags the reload in flight', async () => {
		const { reload } = setup();
		const { recoverFromStaleChunk, isReloading } = await load();

		expect(isReloading()).toBe(false);
		expect(recoverFromStaleChunk(STALE)).toBe(true);
		expect(reload).toHaveBeenCalledTimes(1);
		expect(isReloading()).toBe(true);
	});

	it('ignores errors that a reload would not fix', async () => {
		const { reload } = setup();
		const { recoverFromStaleChunk } = await load();

		expect(recoverFromStaleChunk(new TypeError('x is not a function'))).toBe(false);
		expect(reload).not.toHaveBeenCalled();
	});

	it('reloads at most once a minute, however many chunks fail', async () => {
		vi.useFakeTimers();
		const { reload } = setup();
		const { recoverFromStaleChunk } = await load();

		expect(recoverFromStaleChunk(STALE)).toBe(true);
		expect(recoverFromStaleChunk(STALE)).toBe(false);

		vi.advanceTimersByTime(30_000);
		expect(recoverFromStaleChunk(STALE)).toBe(false);
		expect(reload).toHaveBeenCalledTimes(1);

		vi.advanceTimersByTime(31_000);
		expect(recoverFromStaleChunk(STALE)).toBe(true);
		expect(reload).toHaveBeenCalledTimes(2);
	});

	it('reports instead of reloading when storage is blocked, so it cannot loop', async () => {
		const { reload } = setup({ storage: 'blocked' });
		const { recoverFromStaleChunk, isReloading } = await load();

		expect(recoverFromStaleChunk(STALE)).toBe(false);
		expect(reload).not.toHaveBeenCalled();
		expect(isReloading()).toBe(false);
	});

	it('still recovers when the stored timestamp is corrupt', async () => {
		const { reload, stored } = setup();
		stored.set('lw-chunk-reload', 'not-a-number');
		const { recoverFromStaleChunk } = await load();

		expect(recoverFromStaleChunk(STALE)).toBe(true);
		expect(reload).toHaveBeenCalledTimes(1);
	});
});

describe('listenForStaleChunks', () => {
	it("recovers Vite's preload failures and stops it rethrowing", async () => {
		const { listeners, reload } = setup();
		const { listenForStaleChunks } = await load();
		listenForStaleChunks();

		const event = fakeEvent({ payload: STALE });
		listeners['vite:preloadError'][0](event);

		expect(reload).toHaveBeenCalledTimes(1);
		expect(event.preventDefault).toHaveBeenCalled();
	});

	it('recovers the bare rejections that never reach handleError', async () => {
		const { listeners, reload } = setup();
		const { listenForStaleChunks } = await load();
		listenForStaleChunks();

		const event = fakeEvent({ reason: STALE });
		listeners['unhandledrejection'][0](event);

		expect(reload).toHaveBeenCalledTimes(1);
		expect(event.preventDefault).toHaveBeenCalled();
	});

	it('lets unrelated rejections through to Sentry', async () => {
		const { listeners, reload } = setup();
		const { listenForStaleChunks } = await load();
		listenForStaleChunks();

		const event = fakeEvent({ reason: new TypeError('x is not a function') });
		listeners['unhandledrejection'][0](event);

		expect(reload).not.toHaveBeenCalled();
		expect(event.preventDefault).not.toHaveBeenCalled();
	});
});
