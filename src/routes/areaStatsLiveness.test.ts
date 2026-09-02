/**
 * A failed area-stats read must never reach a visitor as real data.
 *
 * getAreaStats is its own read and can fail on its own — a missing 0017, or
 * that one RPC erroring while reports and events are fine. Three surfaces
 * used to leave it out of their liveness check, so a failure arrived looking
 * like a successful empty result:
 *
 *   /api/reports        gated on reports.ok and events.ok only, then served
 *                       areaStats:[] with live:true AND let the edge cache it
 *                       for 20s. The dashboard poll assigns that straight
 *                       over its state, rendering "No reports yet." for areas
 *                       with plenty.
 *   /outage             reported live: eventsRead.ok, while the volume
 *                       ordering it renders comes from the stats read.
 *   /outage/[i]/[a]     `live` is what turns an unresolvable slug into a 503
 *                       instead of a 404 — and an all-time stat row is one of
 *                       the things that resolves a free-text area. Without
 *                       the stats read in the flag, a stats outage tells
 *                       search engines a real page is gone.
 *
 * This is the doctrine in src/lib/server/resilient.ts: an empty result
 * rendered as "all clear" is worse than the error page it replaced.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { DataProvider } from '$lib/server/data/provider';

const captureException = vi.hoisted(() => vi.fn());
vi.mock('@sentry/sveltekit', () => ({ captureException }));

const provider = vi.hoisted(() => ({ current: null as unknown }));
vi.mock('$lib/server/data/provider', () => ({ getProvider: async () => provider.current }));

// Alert delivery is not what these tests are about, and it reaches WhatsApp.
vi.mock('$lib/server/alerts', () => ({ drainAlerts: vi.fn(async () => {}) }));
vi.mock('$lib/server/whatsapp/send', () => ({ sendWhatsAppText: vi.fn(async () => {}) }));

const { GET } = await import('./api/reports/+server');
const { load: loadDirectory } = await import('./outage/+page.server');
const { load: loadAreaPage } = await import('./outage/[island]/[area]/+page.server');

const STATS_DOWN = new Error('getAreaStats: <!DOCTYPE html>');

/** Everything healthy except, optionally, the area-stats read. */
function fakeProvider({ statsFail = false } = {}): DataProvider {
	return {
		mode: 'supabase',
		runMaintenance: async () => {},
		listPublicReports: async () => [],
		listOutageEvents: async () => [],
		listActiveNotices: async () => [],
		getAreaStats: async () => {
			if (statsFail) throw STATS_DOWN;
			return [];
		}
	} as unknown as DataProvider;
}

beforeEach(() => {
	captureException.mockClear();
	vi.spyOn(console, 'error').mockImplementation(() => {});
});

describe('GET /api/reports', () => {
	async function call(p: DataProvider) {
		provider.current = p;
		const setHeaders = vi.fn();
		const response = await GET({ setHeaders } as unknown as Parameters<typeof GET>[0]);
		return { response, body: await response.json(), setHeaders };
	}

	it('refuses to serve empty area stats as live data', async () => {
		const { response, body } = await call(fakeProvider({ statsFail: true }));

		expect(response.status).toBe(503);
		expect(body).toMatchObject({ ok: false, live: false });
		expect(body.areaStats).toBeUndefined();
	});

	it('never lets the edge cache that failure', async () => {
		// s-maxage would hold the wrong answer for every visitor behind the CDN.
		const { setHeaders } = await call(fakeProvider({ statsFail: true }));
		expect(setHeaders).toHaveBeenCalledWith({ 'cache-control': 'no-store' });
	});

	it('still serves and caches a healthy read', async () => {
		const { response, body, setHeaders } = await call(fakeProvider());

		expect(response.status).toBe(200);
		expect(body).toMatchObject({ ok: true, live: true });
		expect(setHeaders).toHaveBeenCalledWith({
			'cache-control': 'public, s-maxage=20, stale-while-revalidate=40'
		});
	});
});

describe('/outage directory', () => {
	// PageServerLoad's return type includes void for loads that return nothing;
	// this one always returns data.
	async function directoryData(): Promise<{ live: boolean }> {
		return (await loadDirectory({} as Parameters<typeof loadDirectory>[0])) as {
			live: boolean;
		};
	}

	it('is not live when the volume ordering came from a failed read', async () => {
		provider.current = fakeProvider({ statsFail: true });
		expect((await directoryData()).live).toBe(false);
	});

	it('is live when both reads succeed', async () => {
		provider.current = fakeProvider();
		expect((await directoryData()).live).toBe(true);
	});
});

describe('/outage/[island]/[area]', () => {
	const params = { island: 'new-providence', area: 'not-a-curated-area' };

	it('says temporarily unavailable, not gone, when stats are down', async () => {
		// A stat row is one of the three things that can resolve a free-text
		// area, so a stats outage must not be reported to Google as a 404.
		provider.current = fakeProvider({ statsFail: true });
		await expect(
			loadAreaPage({ params } as unknown as Parameters<typeof loadAreaPage>[0])
		).rejects.toMatchObject({ status: 503 });
	});

	it('still 404s an unknown slug when every read succeeded', async () => {
		provider.current = fakeProvider();
		await expect(
			loadAreaPage({ params } as unknown as Parameters<typeof loadAreaPage>[0])
		).rejects.toMatchObject({ status: 404 });
	});
});
