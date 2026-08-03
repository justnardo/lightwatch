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
		// Public output is rounded to ~11 m — the right block, not a doorstep.
		expect(report.latitude).toBe(25.0404);
		expect(report.longitude).toBe(-77.2967);

		await provider.setReportHidden(report.id, true);
		const publicReports = await provider.listPublicReports();
		expect(publicReports.find((r) => r.id === report.id)).toBeUndefined();
	});

	it('anchors a no-GPS confirmation to the cluster it joins, not the island centre', async () => {
		// One-tap confirms post no coordinates. For a free-text area the old
		// fallback was the ISLAND centroid + name jitter — mid-Nassau, km away
		// from the outage being confirmed.
		const first = await provider.createReport({
			sessionId: 'orig',
			source: 'web',
			issueType: 'power_outage',
			island: 'New Providence',
			area: 'Mermaid Blvd',
			latitude: 25.0208,
			longitude: -77.3667
		});
		const confirm = await provider.createReport({
			sessionId: 'confirmer',
			source: 'web',
			issueType: 'power_outage',
			island: 'New Providence',
			area: 'Mermaid Blvd'
		});
		expect(confirm.event?.id).toBe(first.event?.id);
		expect(confirm.report.latitude).toBe(first.event?.centerLatitude);
		expect(confirm.report.longitude).toBe(first.event?.centerLongitude);
		// ...and the guess never moves the cluster centre.
		expect(confirm.event?.centerLatitude).toBe(first.event?.centerLatitude);
		expect(confirm.event?.centerLongitude).toBe(first.event?.centerLongitude);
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

	describe('area alerts', () => {
		const winton = {
			source: 'web' as const,
			issueType: 'power_outage' as const,
			island: 'New Providence',
			area: 'Winton'
		};

		it('queues a verified alert for followers when a cluster verifies — once', async () => {
			await provider.followArea('12425550001', 'New Providence', 'Winton');
			await provider.createReport({ ...winton, sessionId: 'a' });
			await provider.createReport({ ...winton, sessionId: 'b' });
			await provider.createReport({ ...winton, sessionId: 'c' }); // → active

			const alerts = await provider.takePendingAlerts(10);
			expect(alerts).toHaveLength(1);
			expect(alerts[0].kind).toBe('verified');
			expect(alerts[0].phone).toBe('12425550001');
			expect(alerts[0].area).toBe('Winton');
			expect(alerts[0].issueType).toBe('power_outage');

			// A fourth report keeps the event active — no duplicate alert.
			await provider.createReport({ ...winton, sessionId: 'd' });
			expect(await provider.takePendingAlerts(10)).toHaveLength(0);
		});

		it('does not alert non-followers or followers of other areas', async () => {
			await provider.followArea('12425550002', 'New Providence', 'Palmdale');
			await provider.createReport({ ...winton, sessionId: 'a' });
			await provider.createReport({ ...winton, sessionId: 'b' });
			await provider.createReport({ ...winton, sessionId: 'c' });
			expect(await provider.takePendingAlerts(10)).toHaveLength(0);
		});

		it('queues possibly_restored when a verified cluster goes quiet, and resolved on admin action', async () => {
			await provider.followArea('12425550003', 'New Providence', 'Winton');
			await provider.createReport({ ...winton, sessionId: 'a' });
			await provider.createReport({ ...winton, sessionId: 'b' });
			await provider.createReport({ ...winton, sessionId: 'c' });
			await provider.takePendingAlerts(10); // drop the verified alert

			// Age the cluster past the quiet threshold (2× the 3h window),
			// then run maintenance. Test-only reach-in via the shared reference.
			const events = await provider.listOutageEvents();
			const event = events.find((e) => e.area === 'Winton')!;
			event.lastReportedAt = new Date(Date.now() - 4 * 3600_000).toISOString();
			await provider.runMaintenance();

			const quietAlerts = await provider.takePendingAlerts(10);
			expect(quietAlerts).toHaveLength(1);
			expect(quietAlerts[0].kind).toBe('possibly_restored');

			await provider.setEventStatus(event.id, 'resolved');
			const resolvedAlerts = await provider.takePendingAlerts(10);
			expect(resolvedAlerts).toHaveLength(1);
			expect(resolvedAlerts[0].kind).toBe('resolved');
		});

		it('never alerts for clusters that were not verified', async () => {
			await provider.followArea('12425550004', 'New Providence', 'Winton');
			await provider.createReport({ ...winton, sessionId: 'only-one' });
			const events = await provider.listOutageEvents();
			const event = events.find((e) => e.area === 'Winton')!;
			event.lastReportedAt = new Date(Date.now() - 13 * 3600_000).toISOString();
			await provider.runMaintenance(); // monitoring → expired, silently
			expect(await provider.takePendingAlerts(10)).toHaveLength(0);
		});

		it('keeps alert history for the admin panel: pending → sent', async () => {
			await provider.followArea('12425550006', 'New Providence', 'Winton');
			await provider.createReport({ ...winton, sessionId: 'a' });
			await provider.createReport({ ...winton, sessionId: 'b' });
			await provider.createReport({ ...winton, sessionId: 'c' });

			let recent = await provider.listRecentAlerts(10);
			expect(recent).toHaveLength(1);
			expect(recent[0].sentAt).toBeNull();

			await provider.takePendingAlerts(10);
			recent = await provider.listRecentAlerts(10);
			expect(recent).toHaveLength(1); // still in history
			expect(recent[0].sentAt).not.toBeNull();
			// ...but never handed to the sender twice
			expect(await provider.takePendingAlerts(10)).toHaveLength(0);
		});

		it('unfollowArea removes a single subscription, not the whole phone', async () => {
			await provider.followArea('12425550007', 'New Providence', 'Winton');
			await provider.followArea('12425550007', 'Exuma', 'George Town');
			const winton7 = (await provider.listFollowers()).find(
				(f) => f.phone === '12425550007' && f.area === 'Winton'
			)!;
			await provider.unfollowArea(winton7.id);
			expect(await provider.isFollowing('12425550007', 'New Providence', 'Winton')).toBe(false);
			expect(await provider.isFollowing('12425550007', 'Exuma', 'George Town')).toBe(true);
		});

		it('a moderator hold keeps a quiet cluster from expiring; release restores expiry', async () => {
			await provider.createReport({ ...winton, sessionId: 'a' });
			const events = await provider.listOutageEvents();
			const event = events.find((e) => e.area === 'Winton')!;
			// Make it long-quiet so it would normally expire.
			event.lastReportedAt = new Date(Date.now() - 20 * 3600_000).toISOString();

			await provider.holdEvent(event.id, 24);
			await provider.runMaintenance();
			let after = (await provider.listOutageEvents()).find((e) => e.id === event.id)!;
			expect(after.status).not.toBe('expired');
			expect(after.heldUntil).not.toBeNull();

			await provider.releaseHold(event.id);
			await provider.runMaintenance();
			after = (await provider.listOutageEvents()).find((e) => e.id === event.id)!;
			expect(after.status).toBe('expired');
		});

		it('holding an already-expired cluster revives it onto the map', async () => {
			await provider.createReport({ ...winton, sessionId: 'a' });
			const event = (await provider.listOutageEvents()).find((e) => e.area === 'Winton')!;
			// Force it expired (the long-quiet case), then hold it.
			await provider.setEventStatus(event.id, 'expired');
			await provider.holdEvent(event.id, 24);
			const revived = (await provider.listOutageEvents()).find((e) => e.id === event.id)!;
			expect(revived.status).not.toBe('expired'); // visible again
			expect(revived.heldUntil).not.toBeNull();
		});

		it('resolving a held cluster clears the hold', async () => {
			await provider.createReport({ ...winton, sessionId: 'a' });
			const event = (await provider.listOutageEvents()).find((e) => e.area === 'Winton')!;
			await provider.holdEvent(event.id, 24);
			await provider.setEventStatus(event.id, 'resolved');
			const resolved = (await provider.listOutageEvents()).find((e) => e.id === event.id)!;
			expect(resolved.status).toBe('resolved');
			expect(resolved.heldUntil).toBeNull(); // hold cleared — no lingering 📌
		});

		it('a moderator note with notify=true queues a moderator_update per follower', async () => {
			await provider.followArea('12425559001', 'New Providence', 'Winton');
			await provider.followArea('12425559002', 'New Providence', 'Winton');
			await provider.createReport({ ...winton, sessionId: 'a' });
			const event = (await provider.listOutageEvents()).find((e) => e.area === 'Winton')!;

			await provider.setModeratorNote(event.id, 'BPL crews on site, ETA this evening.', true);

			const stored = (await provider.listOutageEvents()).find((e) => e.id === event.id)!;
			expect(stored.moderatorNote).toBe('BPL crews on site, ETA this evening.');
			const pending = await provider.takePendingAlerts(10);
			const updates = pending.filter((a) => a.kind === 'moderator_update');
			expect(updates).toHaveLength(2);
			expect(updates[0].note).toBe('BPL crews on site, ETA this evening.');

			// A second update sends again — moderator updates are not deduped.
			await provider.setModeratorNote(event.id, 'Power restored on the east side.', true);
			const second = (await provider.takePendingAlerts(10)).filter((a) => a.kind === 'moderator_update');
			expect(second).toHaveLength(2);
		});

		it('a moderator note without notify does not alert anyone', async () => {
			await provider.followArea('12425559003', 'New Providence', 'Winton');
			await provider.createReport({ ...winton, sessionId: 'a' });
			const event = (await provider.listOutageEvents()).find((e) => e.area === 'Winton')!;
			await provider.setModeratorNote(event.id, 'Internal note, no blast.', false);
			const updates = (await provider.takePendingAlerts(10)).filter((a) => a.kind === 'moderator_update');
			expect(updates).toHaveLength(0);
		});

		it('unfollowAll stops future alerts', async () => {
			await provider.followArea('12425550005', 'New Providence', 'Winton');
			await provider.unfollowAll('12425550005');
			await provider.createReport({ ...winton, sessionId: 'a' });
			await provider.createReport({ ...winton, sessionId: 'b' });
			await provider.createReport({ ...winton, sessionId: 'c' });
			expect(await provider.takePendingAlerts(10)).toHaveLength(0);
			expect(await provider.isFollowing('12425550005', 'New Providence', 'Winton')).toBe(false);
		});
	});

	describe('history stats', () => {
		it('aggregates the seeded archive with zero-filled days', async () => {
			const stats = await provider.getHistoryStats(30);
			expect(stats.periodDays).toBe(30);
			expect(stats.daily).toHaveLength(30);
			// Chronological, oldest first
			expect(stats.daily[0].date < stats.daily[29].date).toBe(true);
			// Daily buckets sum to the total
			const summed = stats.daily.reduce(
				(n, d) => n + d.powerLoss + d.streetlight + d.applianceDamage,
				0
			);
			expect(summed).toBe(stats.totalReports);
			// The 30-day history seed guarantees real content
			expect(stats.totalReports).toBeGreaterThan(50);
			expect(stats.verifiedEvents).toBeGreaterThan(0);
			expect(stats.topAreas.length).toBeGreaterThan(3);
			expect(stats.topAreas.length).toBeLessThanOrEqual(10);
			// Descending by report count
			for (let i = 1; i < stats.topAreas.length; i++) {
				expect(stats.topAreas[i - 1].reports).toBeGreaterThanOrEqual(stats.topAreas[i].reports);
			}
			// Verified outages that closed produce a plausible median duration
			expect(stats.medianOutageHours === null || stats.medianOutageHours > 0).toBe(true);
		});

		it('a shorter window contains no more than a longer one', async () => {
			const week = await provider.getHistoryStats(7);
			const month = await provider.getHistoryStats(30);
			expect(week.daily).toHaveLength(7);
			expect(week.totalReports).toBeLessThanOrEqual(month.totalReports);
		});

		it('history includes reports that have expired off the live map', async () => {
			await provider.runMaintenance(); // expire everything stale
			const publicReports = await provider.listPublicReports();
			const stats = await provider.getHistoryStats(30);
			expect(stats.totalReports).toBeGreaterThan(publicReports.length);
		});
	});

	it('admin analytics counts sources, moderation state, and alert delivery', async () => {
		const seededFollowers = (await provider.listFollowers()).length;
		await provider.followArea('12425550100', 'New Providence', 'Winton');
		const winton = {
			source: 'web' as const,
			issueType: 'power_outage' as const,
			island: 'New Providence',
			area: 'Winton'
		};
		await provider.createReport({ ...winton, sessionId: 'a' });
		await provider.createReport({ ...winton, sessionId: 'b' });
		await provider.createReport({ ...winton, sessionId: 'c' }); // verifies → queues alert
		const { report } = await provider.createReport({ ...winton, sessionId: 'd' });
		await provider.setReportFlagged(report.id, true);
		await provider.takePendingAlerts(10); // deliver the verified alert

		const analytics = await provider.getAdminAnalytics(30);
		expect(analytics.periodDays).toBe(30);
		const total = analytics.bySource.reduce((n, s) => n + s.count, 0);
		expect(total).toBeGreaterThan(0);
		// Sorted descending
		for (let i = 1; i < analytics.bySource.length; i++) {
			expect(analytics.bySource[i - 1].count).toBeGreaterThanOrEqual(analytics.bySource[i].count);
		}
		expect(analytics.flagged).toBeGreaterThanOrEqual(1);
		expect(analytics.followers).toBe(seededFollowers + 1);
		// The just-added follower is inside any window, so growth registers too.
		expect(analytics.newFollowers).toBeGreaterThanOrEqual(1);
		expect(analytics.alertsSent).toBeGreaterThanOrEqual(1);
		expect(analytics.alertsPending).toBe(0);
	});

	it('listAdminReports applies the optional created_at window', async () => {
		const all = await provider.listAdminReports();
		const fromIso = new Date(Date.now() - 7 * 86_400_000).toISOString();
		const recent = await provider.listAdminReports({ fromIso });
		// History seeds span ~30 days, so a 7-day window must trim the list.
		expect(recent.length).toBeGreaterThan(0);
		expect(recent.length).toBeLessThan(all.length);
		expect(recent.every((r) => r.createdAt >= fromIso)).toBe(true);
		const none = await provider.listAdminReports({ toIso: new Date(0).toISOString() });
		expect(none).toHaveLength(0);
	});

	it('listReportsSince returns every in-window report, newest first', async () => {
		const all = await provider.listAdminReports();
		const since = new Date(Date.now() - 30 * 86_400_000).toISOString();
		const windowed = await provider.listReportsSince(since);
		expect(windowed.length).toBe(all.filter((r) => r.createdAt >= since).length);
		for (let i = 1; i < windowed.length; i++) {
			expect(windowed[i - 1].createdAt >= windowed[i].createdAt).toBe(true);
		}
		// Not the flagged-first moderation ordering — pure recency for exports
		expect(windowed.every((r) => r.createdAt >= since)).toBe(true);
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

describe('recentAreaReportAt (duplicate-confirm absorption)', () => {
	it('matches same session + island + area within the window, case-insensitively', async () => {
		const provider = new DemoProvider();
		const { report } = await provider.createReport({
			sessionId: 'dup-1',
			source: 'web',
			issueType: 'power_outage',
			island: 'New Providence',
			area: 'Pinewood Gardens'
		});
		const hourAgo = new Date(Date.now() - 3600_000).toISOString();
		// The timestamp comes back, not just a boolean — the form tells the
		// reporter *when* they already reported this area.
		expect(
			await provider.recentAreaReportAt(
				'dup-1',
				'New Providence',
				'pinewood gardens',
				'power_loss',
				hourAgo
			)
		).toBe(report.createdAt);
		// Different session, area, issue family, or an expired window: no match.
		expect(
			await provider.recentAreaReportAt(
				'dup-2',
				'New Providence',
				'Pinewood Gardens',
				'power_loss',
				hourAgo
			)
		).toBeNull();
		expect(
			await provider.recentAreaReportAt('dup-1', 'New Providence', 'Winton', 'power_loss', hourAgo)
		).toBeNull();
		expect(
			await provider.recentAreaReportAt(
				'dup-1',
				'New Providence',
				'Pinewood Gardens',
				'streetlight',
				hourAgo
			)
		).toBeNull();
		expect(
			await provider.recentAreaReportAt(
				'dup-1',
				'New Providence',
				'Pinewood Gardens',
				'power_loss',
				new Date(Date.now() + 60_000).toISOString()
			)
		).toBeNull();
	});

	it('ignores a hidden report, so moderation does not lock the reporter out', async () => {
		const provider = new DemoProvider();
		const { report } = await provider.createReport({
			sessionId: 'dup-hidden',
			source: 'web',
			issueType: 'power_outage',
			island: 'New Providence',
			area: 'Winton'
		});
		const hourAgo = new Date(Date.now() - 3600_000).toISOString();
		expect(
			await provider.recentAreaReportAt(
				'dup-hidden',
				'New Providence',
				'Winton',
				'power_loss',
				hourAgo
			)
		).toBe(report.createdAt);
		// Hidden reports are off the map and out of the count, so they can't
		// stand in for this person's voice — otherwise moderating one away
		// would silently bar them from reporting again for three hours.
		await provider.setReportHidden(report.id, true);
		expect(
			await provider.recentAreaReportAt(
				'dup-hidden',
				'New Providence',
				'Winton',
				'power_loss',
				hourAgo
			)
		).toBeNull();
	});

	it('returns the most recent match when the session reported the area twice', async () => {
		const provider = new DemoProvider();
		const base = {
			sessionId: 'dup-3',
			source: 'web' as const,
			issueType: 'power_outage' as const,
			island: 'New Providence',
			area: 'Winton'
		};
		await provider.createReport({ ...base, description: 'first' });
		const { report: second } = await provider.createReport({ ...base, description: 'second' });
		const hourAgo = new Date(Date.now() - 3600_000).toISOString();
		expect(
			await provider.recentAreaReportAt('dup-3', 'New Providence', 'Winton', 'power_loss', hourAgo)
		).toBe(second.createdAt);
	});
});

describe('restoration signals ("[Power restored]" reports)', () => {
	const winton = {
		source: 'web' as const,
		issueType: 'power_outage' as const,
		island: 'New Providence',
		area: 'Winton'
	};

	it('never verify or extend an outage cluster', async () => {
		const provider = new DemoProvider();
		await provider.createReport({ ...winton, sessionId: 'r1' });
		await provider.createReport({ ...winton, sessionId: 'r2' });
		// A third DISTINCT person saying "power came back" must not verify.
		const { event } = await provider.createReport({
			...winton,
			sessionId: 'r3',
			description: '[Power restored] all good now'
		});
		expect(event?.uniqueReporterCount).toBe(2);
		expect(event?.status).toBe('monitoring');
	});

	it('never start a new cluster on their own', async () => {
		const provider = new DemoProvider();
		const { event } = await provider.createReport({
			...winton,
			area: 'Quiet Corner',
			sessionId: 'r9',
			description: '[Power restored]'
		});
		expect(event).toBeNull();
	});
});

describe('requeueAlert', () => {
	it('returns a failed alert to the outbox at most twice', async () => {
		const provider = new DemoProvider();
		await provider.followArea('12425550030', 'New Providence', 'Winton');
		await provider.createReport({
			source: 'web',
			issueType: 'power_outage',
			island: 'New Providence',
			area: 'Winton',
			sessionId: 'a'
		});
		await provider.createReport({
			source: 'web',
			issueType: 'power_outage',
			island: 'New Providence',
			area: 'Winton',
			sessionId: 'b'
		});
		await provider.createReport({
			source: 'web',
			issueType: 'power_outage',
			island: 'New Providence',
			area: 'Winton',
			sessionId: 'c'
		});
		const [alert] = await provider.takePendingAlerts(10);
		expect(alert).toBeDefined();

		await provider.requeueAlert(alert.id); // attempt 2
		expect((await provider.takePendingAlerts(10)).length).toBe(1);
		await provider.requeueAlert(alert.id); // attempt 3
		expect((await provider.takePendingAlerts(10)).length).toBe(1);
		await provider.requeueAlert(alert.id); // exhausted — stays consumed
		expect((await provider.takePendingAlerts(10)).length).toBe(0);
	});
});
