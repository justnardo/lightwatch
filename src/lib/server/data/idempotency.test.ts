/**
 * A report retried after a lost response must resolve to the report already
 * stored, never a second one.
 *
 * The failure this guards against is not hypothetical: on 2026-08-01 a single
 * reporter in Nassau submitted once over a flaky outage connection, the
 * response was lost, the offline queue re-sent, and the map showed a cluster
 * with unique_reporter_count = 2 — one person presented as two neighbours
 * independently confirming an outage.
 */

import { describe, expect, it } from 'vitest';
import { DemoProvider } from './demo';
import type { NewReportInput } from '$lib/types';

function attempt(overrides: Partial<NewReportInput> = {}): NewReportInput {
	return {
		sessionId: 'sess-a',
		source: 'web',
		issueType: 'power_outage',
		island: 'New Providence',
		area: 'Coral Harbour',
		latitude: null,
		longitude: null,
		description: null,
		photoUrls: [],
		clientReportId: '3f2a1b4c-5d6e-4f70-8a9b-0c1d2e3f4a5b',
		...overrides
	};
}

describe('report submission idempotency', () => {
	it('returns the stored report instead of writing a second one', async () => {
		const provider = new DemoProvider();
		const first = await provider.createReport(attempt());
		const second = await provider.createReport(attempt());
		expect(second.report.id).toBe(first.report.id);
	});

	it('does not count a retry as another reporter', async () => {
		const provider = new DemoProvider();
		await provider.createReport(attempt());
		const after = await provider.createReport(attempt());
		// The retry must not push the cluster toward verification on its own.
		expect(after.event?.uniqueReporterCount).toBe(1);
		expect(after.event?.reportCount).toBe(1);
	});

	it('still counts a retry that arrived on a fresh session', async () => {
		// The lost response also carries Set-Cookie, so the retry often arrives
		// with a brand-new session id. The key, not the session, is what makes
		// it the same report.
		const provider = new DemoProvider();
		const first = await provider.createReport(attempt());
		const retry = await provider.createReport(attempt({ sessionId: 'sess-b' }));
		expect(retry.report.id).toBe(first.report.id);
		expect(retry.event?.uniqueReporterCount).toBe(1);
	});

	it('treats a genuinely different attempt as a new report', async () => {
		const provider = new DemoProvider();
		const first = await provider.createReport(attempt());
		const other = await provider.createReport(
			attempt({
				sessionId: 'sess-b',
				clientReportId: '9e8d7c6b-5a4f-4321-9876-0f1e2d3c4b5a'
			})
		);
		expect(other.report.id).not.toBe(first.report.id);
		expect(other.event?.uniqueReporterCount).toBe(2);
	});

	it('leaves sources that send no key unaffected', async () => {
		const provider = new DemoProvider();
		const first = await provider.createReport(attempt({ clientReportId: null }));
		const second = await provider.createReport(
			attempt({ clientReportId: null, sessionId: 'sess-b' })
		);
		expect(second.report.id).not.toBe(first.report.id);
	});
});
