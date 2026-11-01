import { describe, expect, it } from 'vitest';
import type { OutageEvent, Report } from '$lib/types';
import { computeGrowthMetrics } from './growth';

const NOW = new Date('2026-11-01T17:00:00Z');
const minutesAgo = (m: number) => new Date(NOW.getTime() - m * 60_000).toISOString();
const daysAgo = (d: number) => new Date(NOW.getTime() - d * 86_400_000).toISOString();

let seq = 0;
function report(over: Partial<Report>): Report {
	seq += 1;
	return {
		id: `r${seq}`,
		sessionId: 's',
		source: 'web',
		issueType: 'power_outage',
		issueFamily: 'power_loss',
		outageEventId: null,
		island: 'New Providence',
		area: 'Cable Beach',
		latitude: null,
		longitude: null,
		locationSource: 'area',
		description: null,
		status: 'reported',
		photoUrls: [],
		createdAt: minutesAgo(10),
		updatedAt: minutesAgo(10),
		expiresAt: minutesAgo(-600),
		isFlagged: false,
		isHidden: false,
		...over
	};
}

function event(over: Partial<OutageEvent>): OutageEvent {
	return {
		id: 'e1',
		island: 'New Providence',
		area: 'Cable Beach',
		centerLatitude: null,
		centerLongitude: null,
		issueFamily: 'power_loss',
		dominantIssueType: 'power_outage',
		status: 'active',
		reportCount: 0,
		uniqueReporterCount: 0,
		firstReportedAt: null,
		lastReportedAt: null,
		resolvedAt: null,
		heldUntil: null,
		moderatorNote: null,
		moderatorNoteAt: null,
		...over
	} as OutageEvent;
}

describe('computeGrowthMetrics', () => {
	it('measures time to verify at the 3rd distinct reporter, not the 3rd report', () => {
		const e = event({ uniqueReporterCount: 4, firstReportedAt: minutesAgo(120) });
		const reports = [
			report({ sessionId: 'a', outageEventId: 'e1', createdAt: minutesAgo(120) }),
			report({ sessionId: 'a', outageEventId: 'e1', createdAt: minutesAgo(115) }), // same person again
			report({ sessionId: 'b', outageEventId: 'e1', createdAt: minutesAgo(110) }),
			report({ sessionId: 'c', outageEventId: 'e1', createdAt: minutesAgo(95) }), // verifies: 25 min
			report({ sessionId: 'd', outageEventId: 'e1', createdAt: minutesAgo(60) })
		];
		const g = computeGrowthMetrics(reports, [e], 7, NOW);
		expect(g.verifiedMeasured).toBe(1);
		expect(g.medianMinutesToVerify).toBe(25);
		expect(g.uniqueReporters).toBe(4);
	});

	it('ignores hidden reports and restoration signals when counting reporters', () => {
		const e = event({ uniqueReporterCount: 3, firstReportedAt: minutesAgo(60) });
		const reports = [
			report({ sessionId: 'a', outageEventId: 'e1', createdAt: minutesAgo(60) }),
			report({ sessionId: 'x', outageEventId: 'e1', createdAt: minutesAgo(55), isHidden: true }),
			report({
				sessionId: 'y',
				outageEventId: 'e1',
				createdAt: minutesAgo(50),
				description: '[Power restored] back on'
			}),
			report({ sessionId: 'b', outageEventId: 'e1', createdAt: minutesAgo(40) }),
			report({ sessionId: 'c', outageEventId: 'e1', createdAt: minutesAgo(30) })
		];
		const g = computeGrowthMetrics(reports, [e], 7, NOW);
		expect(g.medianMinutesToVerify).toBe(30);
		expect(g.uniqueReporters).toBe(3);
	});

	it('never lets an attached appliance-damage report verify an outage', () => {
		// Outage reporters at minutes 0, 10 and 30, plus a different person's
		// damage report at minute 5 that corroboration attached to the event.
		const e = event({ uniqueReporterCount: 3, firstReportedAt: minutesAgo(60) });
		const reports = [
			report({ sessionId: 'a', outageEventId: 'e1', createdAt: minutesAgo(60) }),
			report({
				sessionId: 'dmg',
				outageEventId: 'e1',
				createdAt: minutesAgo(55),
				issueType: 'appliance_damage',
				issueFamily: 'appliance_damage'
			}),
			report({ sessionId: 'b', outageEventId: 'e1', createdAt: minutesAgo(50) }),
			report({ sessionId: 'c', outageEventId: 'e1', createdAt: minutesAgo(30) })
		];
		const g = computeGrowthMetrics(reports, [e], 7, NOW);
		expect(g.medianMinutesToVerify).toBe(30); // not 10
		// …but the damage reporter is still a reporter.
		expect(g.uniqueReporters).toBe(4);
	});

	it('skips events below the verification threshold', () => {
		const e = event({ uniqueReporterCount: 2, firstReportedAt: minutesAgo(60) });
		const g = computeGrowthMetrics([], [e], 7, NOW);
		expect(g.verifiedMeasured).toBe(0);
		expect(g.medianMinutesToVerify).toBeNull();
	});

	it('separates new reporters from returning ones', () => {
		const reports = [
			// "old": first reported 60 days ago, back this week for a new outage
			report({ sessionId: 'old', outageEventId: 'past', createdAt: daysAgo(60) }),
			report({ sessionId: 'old', outageEventId: 'e1', createdAt: minutesAgo(30) }),
			// "fresh": first ever report today
			report({ sessionId: 'fresh', outageEventId: 'e1', createdAt: minutesAgo(20) }),
			// "twice": two reports in the same outage — still one outage
			report({ sessionId: 'twice', outageEventId: 'e1', createdAt: minutesAgo(25) }),
			report({ sessionId: 'twice', outageEventId: 'e1', createdAt: minutesAgo(5) }),
			// outside the window entirely
			report({ sessionId: 'gone', createdAt: daysAgo(40) })
		];
		const g = computeGrowthMetrics(reports, [], 7, NOW);
		expect(g.uniqueReporters).toBe(3);
		expect(g.newReporters).toBe(2);
		expect(g.repeatReporters).toBe(1);
	});

	it('tells unclustered reports apart by Nassau calendar day', () => {
		const reports = [
			// 7:30pm and 8:30pm Nassau (EDT) on Oct 30 straddle UTC midnight —
			// one evening's outage, not two
			report({ sessionId: 'a', createdAt: '2026-10-30T23:30:00Z' }),
			report({ sessionId: 'a', createdAt: '2026-10-31T00:30:00Z' }),
			report({ sessionId: 'b', createdAt: '2026-10-29T15:00:00Z' }),
			report({ sessionId: 'b', createdAt: '2026-10-31T15:00:00Z' })
		];
		const g = computeGrowthMetrics(reports, [], 7, NOW);
		expect(g.repeatReporters).toBe(1); // only b
	});

	it('counts reports by acquisition channel, with unknown for unattributed', () => {
		const reports = [
			report({ sessionId: 'a', acqChannel: 'search', acqDetail: 'google.com' }),
			report({ sessionId: 'b', acqChannel: 'search', acqDetail: 'google.com' }),
			report({ sessionId: 'c', acqChannel: 'whatsapp', acqDetail: 'bot' }),
			report({ sessionId: 'd' }),
			report({ sessionId: 'e', acqChannel: 'search', isHidden: true })
		];
		expect(computeGrowthMetrics(reports, [], 7, NOW).byChannel).toEqual([
			{ channel: 'search', count: 2 },
			{ channel: 'unknown', count: 1 },
			{ channel: 'whatsapp', count: 1 }
		]);
	});
});
