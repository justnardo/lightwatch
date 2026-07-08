import { describe, expect, it } from 'vitest';
import { MAX_QUEUE_AGE_MS, isStale } from './offlineQueue';
import { REPORT_TTL_HOURS } from './constants';

describe('offline queue staleness', () => {
	it('matches the live report TTL', () => {
		expect(MAX_QUEUE_AGE_MS).toBe(REPORT_TTL_HOURS * 3600_000);
	});

	it('keeps fresh reports and drops expired ones', () => {
		const now = 1_700_000_000_000;
		expect(isStale(now - 1000, now)).toBe(false);
		expect(isStale(now - MAX_QUEUE_AGE_MS, now)).toBe(false); // boundary: still allowed
		expect(isStale(now - MAX_QUEUE_AGE_MS - 1, now)).toBe(true);
	});
});
