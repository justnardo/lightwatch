import { describe, expect, it } from 'vitest';
import type { OutageEvent, Report } from '$lib/types';
import { assignToEvent, corroborateDamage, expireStale, recomputeEvent } from './clustering';

const NOW = new Date('2026-07-06T20:00:00Z');

function hoursAgo(h: number): string {
	return new Date(NOW.getTime() - h * 3600_000).toISOString();
}

let seq = 0;
function makeReport(overrides: Partial<Report> = {}): Report {
	seq += 1;
	return {
		id: `r-${seq}`,
		sessionId: `s-${seq}`,
		source: 'web',
		issueType: 'power_outage',
		issueFamily: 'power_loss',
		outageEventId: null,
		island: 'New Providence',
		area: 'Pinewood Gardens',
		latitude: 25.011,
		longitude: -77.325,
		locationSource: 'device',
		description: null,
		status: 'reported',
		photoUrls: [],
		createdAt: hoursAgo(1),
		updatedAt: hoursAgo(1),
		expiresAt: hoursAgo(-11),
		isFlagged: false,
		isHidden: false,
		...overrides
	};
}

function makeEvent(overrides: Partial<OutageEvent> = {}): OutageEvent {
	seq += 1;
	return {
		id: `e-${seq}`,
		island: 'New Providence',
		area: 'Pinewood Gardens',
		centerLatitude: 25.011,
		centerLongitude: -77.325,
		issueFamily: 'power_loss',
		dominantIssueType: 'power_outage',
		status: 'monitoring',
		reportCount: 1,
		uniqueReporterCount: 1,
		firstReportedAt: hoursAgo(1),
		lastReportedAt: hoursAgo(1),
		resolvedAt: null,
		heldUntil: null,
		moderatorNote: null,
		moderatorNoteAt: null,
		...overrides
	};
}

describe('assignToEvent', () => {
	it('joins an open event in the same island+area+family within the window', () => {
		const event = makeEvent({ lastReportedAt: hoursAgo(1) });
		const report = makeReport({ issueType: 'flickering_power' });
		expect(assignToEvent(report, [event], NOW)?.id).toBe(event.id);
	});

	it('collapses different power-loss symptoms into one event (family grouping)', () => {
		const event = makeEvent({ dominantIssueType: 'power_outage' });
		const lowVoltage = makeReport({ issueType: 'low_voltage' });
		expect(assignToEvent(lowVoltage, [event], NOW)?.id).toBe(event.id);
	});

	it('keeps streetlight reports out of power-loss events', () => {
		const event = makeEvent({ issueFamily: 'power_loss' });
		const streetlight = makeReport({
			issueType: 'broken_streetlight',
			issueFamily: 'streetlight'
		});
		expect(assignToEvent(streetlight, [event], NOW)).toBeNull();
	});

	it('ignores events outside the 3h window', () => {
		const stale = makeEvent({ lastReportedAt: hoursAgo(4) });
		expect(assignToEvent(makeReport(), [stale], NOW)).toBeNull();
	});

	it('ignores resolved/expired events', () => {
		const resolved = makeEvent({ status: 'resolved' });
		const expired = makeEvent({ status: 'expired' });
		expect(assignToEvent(makeReport(), [resolved, expired], NOW)).toBeNull();
	});

	it('never assigns appliance_damage to an event', () => {
		const event = makeEvent();
		const damage = makeReport({
			issueType: 'appliance_damage',
			issueFamily: 'appliance_damage'
		});
		expect(assignToEvent(damage, [event], NOW)).toBeNull();
	});

	it('requires matching area', () => {
		const event = makeEvent({ area: 'Carmichael' });
		expect(assignToEvent(makeReport({ area: 'Fox Hill' }), [event], NOW)).toBeNull();
	});
});

describe('recomputeEvent', () => {
	it('rounds the cluster centre so a lone reporter is not pinpointed', () => {
		// Reports are stored at ~1 m now. A cluster with one report has that
		// reporter's own fix as its centre, and event centres are published on the
		// map, the public API and area pages — so the centre has to be blurred to
		// the same ~11 m the report itself is, or the privacy notice is a lie.
		const event = makeEvent();
		const solo = makeReport({ latitude: 25.0403987, longitude: -77.2967123 });
		const updated = recomputeEvent(event, [solo]);
		expect(updated.centerLatitude).toBe(25.0404);
		expect(updated.centerLongitude).toBe(-77.2967);
	});

	it('counts unique reporters, not raw submissions', () => {
		const event = makeEvent();
		const spammer = [
			makeReport({ sessionId: 'same' }),
			makeReport({ sessionId: 'same' }),
			makeReport({ sessionId: 'same' })
		];
		const updated = recomputeEvent(event, spammer);
		expect(updated.reportCount).toBe(3);
		expect(updated.uniqueReporterCount).toBe(1);
		expect(updated.status).toBe('monitoring');
	});

	it('promotes to active at 3 distinct reporters', () => {
		const event = makeEvent();
		const updated = recomputeEvent(event, [makeReport(), makeReport(), makeReport()]);
		expect(updated.uniqueReporterCount).toBe(3);
		expect(updated.status).toBe('active');
	});

	it('never lets fallback or anchored coordinates move the centre', () => {
		// A no-GPS confirm carries the island/area centroid (or the cluster's
		// own centre) — a display guess. Averaging it in dragged the Mermaid
		// Blvd cluster toward mid-Nassau, km from every actual reporter.
		const event = makeEvent({ centerLatitude: 25.011, centerLongitude: -77.325 });
		const updated = recomputeEvent(event, [
			makeReport({ latitude: 25.011, longitude: -77.325 }),
			makeReport({ latitude: 25.0443, longitude: -77.3504, locationSource: 'area' }),
			makeReport({ latitude: 25.011, longitude: -77.325, locationSource: 'anchor' })
		]);
		expect(updated.centerLatitude).toBe(25.011);
		expect(updated.centerLongitude).toBe(-77.325);

		// With no device-located members at all, the centre stays put.
		const guessOnly = recomputeEvent(event, [
			makeReport({ latitude: 25.0443, longitude: -77.3504, locationSource: 'area' })
		]);
		expect(guessOnly.centerLatitude).toBe(25.011);
		expect(guessOnly.centerLongitude).toBe(-77.325);
	});

	it('picks the dominant issue type and averages the centroid', () => {
		const event = makeEvent();
		const updated = recomputeEvent(event, [
			makeReport({ issueType: 'power_outage', latitude: 25.0, longitude: -77.3 }),
			makeReport({ issueType: 'power_outage', latitude: 25.02, longitude: -77.32 }),
			makeReport({ issueType: 'flickering_power', latitude: 25.01, longitude: -77.31 })
		]);
		expect(updated.dominantIssueType).toBe('power_outage');
		expect(updated.centerLatitude).toBeCloseTo(25.01, 5);
		expect(updated.centerLongitude).toBeCloseTo(-77.31, 5);
	});

	it('keeps a quiet possibly_restored event demoted, revives it on fresh evidence', () => {
		// The expiry pass demotes at one quiet cluster window; a recompute pass
		// running right after (as the production cron does every minute) must
		// not flip the cluster back to a live status while it stays quiet.
		const demoted = makeEvent({ status: 'possibly_restored', lastReportedAt: hoursAgo(4) });
		const quietMembers = [makeReport({ createdAt: hoursAgo(4) })];
		expect(recomputeEvent(demoted, quietMembers, NOW).status).toBe('possibly_restored');

		// A fresh member report is real evidence — back to a live status.
		const revived = recomputeEvent(demoted, [...quietMembers, makeReport()], NOW);
		expect(revived.status).toBe('monitoring');
	});

	it('excludes hidden reports and never demotes resolved events', () => {
		const resolved = makeEvent({ status: 'resolved' });
		const updated = recomputeEvent(resolved, [
			makeReport({ isHidden: true }),
			makeReport(),
			makeReport(),
			makeReport()
		]);
		expect(updated.reportCount).toBe(3);
		expect(updated.status).toBe('resolved');
	});
});

describe('corroborateDamage', () => {
	it('links appliance damage to an overlapping power_loss event', () => {
		const event = makeEvent({ status: 'active', lastReportedAt: hoursAgo(2) });
		const damage = makeReport({
			issueType: 'appliance_damage',
			issueFamily: 'appliance_damage'
		});
		expect(corroborateDamage(damage, [event], NOW)?.id).toBe(event.id);
	});

	it('does not link to streetlight events or other areas', () => {
		const street = makeEvent({ issueFamily: 'streetlight' });
		const elsewhere = makeEvent({ area: 'Carmichael' });
		const damage = makeReport({
			issueType: 'appliance_damage',
			issueFamily: 'appliance_damage'
		});
		expect(corroborateDamage(damage, [street, elsewhere], NOW)).toBeNull();
	});
});

describe('expireStale', () => {
	it('expires reports past their TTL and quiet events', () => {
		const oldReport = makeReport({ expiresAt: hoursAgo(1) });
		const freshReport = makeReport({ expiresAt: hoursAgo(-5) });
		// Quiet past one cluster window (3h) but short of two (6h) → demoted, not gone.
		const quietEvent = makeEvent({ status: 'active', lastReportedAt: hoursAgo(4) });
		const busyEvent = makeEvent({ status: 'active', lastReportedAt: hoursAgo(1) });

		expireStale([oldReport, freshReport], [quietEvent, busyEvent], NOW);

		expect(oldReport.status).toBe('expired');
		expect(freshReport.status).toBe('reported');
		expect(quietEvent.status).toBe('possibly_restored');
		expect(busyEvent.status).toBe('active');
	});

	it('removes resolved markers 3h after resolution, keeps fresher ones', () => {
		const oldResolved = makeReport({ status: 'resolved', updatedAt: hoursAgo(4) });
		const freshResolved = makeReport({ status: 'resolved', updatedAt: hoursAgo(2) });
		const oldResolvedEvent = makeEvent({ status: 'resolved', resolvedAt: hoursAgo(4) });
		const freshResolvedEvent = makeEvent({ status: 'resolved', resolvedAt: hoursAgo(2) });

		expireStale([oldResolved, freshResolved], [oldResolvedEvent, freshResolvedEvent], NOW);

		expect(oldResolved.status).toBe('expired');
		expect(freshResolved.status).toBe('resolved');
		expect(oldResolvedEvent.status).toBe('expired');
		expect(freshResolvedEvent.status).toBe('resolved');
	});

	it('a live moderator hold suspends expiry, and a lapsed one does not', () => {
		const held = makeEvent({
			status: 'active',
			lastReportedAt: hoursAgo(20), // long past the 6h expire threshold
			heldUntil: hoursAgo(-6) // 6h in the future
		});
		const lapsedHold = makeEvent({
			status: 'active',
			lastReportedAt: hoursAgo(20),
			heldUntil: hoursAgo(1) // hold already expired
		});

		expireStale([], [held, lapsedHold], NOW);

		expect(held.status).toBe('active'); // protected by the live hold
		expect(lapsedHold.status).toBe('expired'); // hold lapsed → normal expiry
	});
});
