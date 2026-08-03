import { beforeEach, describe, expect, it, vi } from 'vitest';
import { readOr, tryRun } from './resilient';

const captureException = vi.hoisted(() => vi.fn());
vi.mock('@sentry/sveltekit', () => ({ captureException }));

beforeEach(() => {
	captureException.mockClear();
	vi.spyOn(console, 'error').mockImplementation(() => {});
});

describe('readOr', () => {
	it('returns the read value and ok:true on success', async () => {
		const result = await readOr('listOutageEvents', [], async () => [{ id: 'e-1' }]);
		expect(result).toEqual({ value: [{ id: 'e-1' }], ok: true });
		expect(captureException).not.toHaveBeenCalled();
	});

	it('falls back with ok:false when the read throws, and reports it', async () => {
		// The shape of the real failure: Supabase behind Cloudflare returning a
		// 522 HTML page, which the client surfaces as an error.
		const boom = new Error('listOutageEvents: <!DOCTYPE html>');
		const result = await readOr('listOutageEvents', [], async () => {
			throw boom;
		});

		expect(result.ok).toBe(false);
		expect(result.value).toEqual([]);
		// Degrading must never hide the failure — it still has to reach Sentry.
		expect(captureException).toHaveBeenCalledWith(boom, {
			tags: { degraded: 'listOutageEvents' }
		});
	});

	it('ok:false is what distinguishes a real empty result from a failed one', async () => {
		const genuinelyEmpty = await readOr('listOutageEvents', [], async () => []);
		const failed = await readOr('listOutageEvents', [], async () => {
			throw new Error('unreachable');
		});

		// Both carry [], so callers must branch on ok — an empty map rendered as
		// "all clear" during an island-wide outage is the bug this guards.
		expect(genuinelyEmpty.value).toEqual(failed.value);
		expect(genuinelyEmpty.ok).toBe(true);
		expect(failed.ok).toBe(false);
	});
});

describe('tryRun', () => {
	it('returns true when the work succeeds', async () => {
		expect(await tryRun('runMaintenance', async () => {})).toBe(true);
		expect(captureException).not.toHaveBeenCalled();
	});

	it('swallows and reports a failure instead of throwing', async () => {
		const boom = new Error('expire_stale_reports: TypeError: fetch failed');
		await expect(
			tryRun('runMaintenance', async () => {
				throw boom;
			})
		).resolves.toBe(false);
		expect(captureException).toHaveBeenCalledWith(boom, {
			tags: { degraded: 'runMaintenance' }
		});
	});
});
