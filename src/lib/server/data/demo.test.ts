import { beforeEach, describe, expect, it } from 'vitest';
import { DemoProvider } from './demo';

describe('DemoProvider', () => {
	let provider: DemoProvider;

	beforeEach(() => {
		provider = new DemoProvider();
	});

	it('seeds a verified Pinewood power_loss cluster and a monitoring Carmichael one', async () => {
		const events = await provider.listOutageEvents();
		const pinewood = events.find(
			(e) => e.area === 'Pinewood Gardens' && e.issueFamily === 'power_loss'
		);
		const carmichael = events.find((e) => e.area === 'Carmichael');
		expect(pinewood?.status).toBe('active');
		expect(pinewood!.uniqueReporterCount).toBeGreaterThanOrEqual(3);
		expect(carmichael?.status).toBe('monitoring');
	});

	it('links the seeded appliance damage report to the Pinewood outage', async () => {
		const reports = await provider.listPublicReports();
		const damage = reports.find((r) => r.issueType === 'appliance_damage');
		const events = await provider.listOutageEvents();
		const pinewood = events.find(
			(e) => e.area === 'Pinewood Gardens' && e.issueFamily === 'power_loss'
		);
		expect(damage?.outageEventId).toBe(pinewood?.id);
	});

	it('clusters new reports and verifies at 3 distinct sessions', async () => {
		const input = {
			source: 'web' as const,
			issueType: 'power_outage' as const,
			island: 'New Providence',
			area: 'Winton',
			latitude: 25.0417,
			longitude: -77.2691
		};
		const first = await provider.createReport({ ...input, sessionId: 'a' });
		expect(first.event?.status).toBe('monitoring');
		await provider.createReport({ ...input, sessionId: 'b' });
		const third = await provider.createReport({ ...input, sessionId: 'c' });
		expect(third.event?.status).toBe('active');
		expect(third.event?.uniqueReporterCount).toBe(3);
	});

	it('does not verify when one session spams', async () => {
		const input = {
			sessionId: 'spammer',
			source: 'web' as const,
			issueType: 'power_outage' as const,
			island: 'New Providence',
			area: 'Adelaide'
		};
		await provider.createReport(input);
		await provider.createReport(input);
		const third = await provider.createReport(input);
		expect(third.event?.status).toBe('monitoring');
		expect(third.event?.uniqueReporterCount).toBe(1);
	});

	it('rounds public coordinates and hides hidden reports', async () => {
		const { report } = await provider.createReport({
			sessionId: 'privacy',
			source: 'web',
			issueType: 'power_outage',
			island: 'New Providence',
			area: 'Sea Breeze',
			latitude: 25.0403987,
			longitude: -77.2967123
		});
		expect(report.latitude).toBe(25.04);
		expect(report.longitude).toBe(-77.297);

		await provider.setReportHidden(report.id, true);
		const publicReports = await provider.listPublicReports();
		expect(publicReports.find((r) => r.id === report.id)).toBeUndefined();
	});

	it('counts recent reports per session for rate limiting', async () => {
		const input = {
			sessionId: 'counter',
			source: 'web' as const,
			issueType: 'low_voltage' as const,
			island: 'New Providence',
			area: 'Palmdale'
		};
		await provider.createReport(input);
		await provider.createReport(input);
		const count = await provider.countRecentReports('counter', Date.now() - 3600_000);
		expect(count).toBe(2);
	});

	it('resolving an event resolves its open member reports', async () => {
		const events = await provider.listOutageEvents();
		const pinewood = events.find(
			(e) => e.area === 'Pinewood Gardens' && e.issueFamily === 'power_loss'
		)!;
		await provider.setEventStatus(pinewood.id, 'resolved');
		const admin = await provider.listAdminReports();
		const members = admin.filter(
			(r) => r.outageEventId === pinewood.id && r.issueFamily === 'power_loss'
		);
		expect(members.every((m) => m.status === 'resolved')).toBe(true);
	});
});
