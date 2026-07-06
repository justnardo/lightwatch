/**
 * Demo seed — realistic New Providence activity so the app looks alive the
 * moment it starts. Timestamps are relative to "now" so the demo never
 * looks stale. The clustering engine itself groups these on load, which
 * doubles as a live exercise of the production logic.
 */

import { familyOf, NP_AREA_COORDS, REPORT_TTL_HOURS } from '$lib/constants';
import type { IssueType, Report } from '$lib/types';

let seq = 0;

interface SeedSpec {
	area: string;
	issueType: IssueType;
	hoursAgo: number;
	/** Distinct reporter key; reports sharing this simulate one person re-submitting. */
	reporter: string;
	description?: string;
	source?: Report['source'];
	status?: Report['status'];
	jitter?: [number, number];
}

function makeSeedReport(spec: SeedSpec, now: Date): Report {
	seq += 1;
	const created = new Date(now.getTime() - spec.hoursAgo * 3600_000);
	const base = NP_AREA_COORDS[spec.area] ?? [25.0443, -77.3504];
	const [dLat, dLng] = spec.jitter ?? [0, 0];
	return {
		id: `seed-${seq}`,
		sessionId: `seed-session-${spec.reporter}`,
		source: spec.source ?? 'whatsapp',
		issueType: spec.issueType,
		issueFamily: familyOf(spec.issueType),
		outageEventId: null,
		island: 'New Providence',
		area: spec.area,
		latitude: base[0] + dLat,
		longitude: base[1] + dLng,
		description: spec.description ?? null,
		status: spec.status ?? 'reported',
		photoUrls: [],
		createdAt: created.toISOString(),
		updatedAt: created.toISOString(),
		expiresAt: new Date(created.getTime() + REPORT_TTL_HOURS * 3600_000).toISOString(),
		isFlagged: false,
		isHidden: false
	};
}

export function buildSeedReports(now: Date): Report[] {
	const specs: SeedSpec[] = [
		// --- Pinewood Gardens: verified power outage (4 distinct reporters, ~1h old)
		{
			area: 'Pinewood Gardens',
			issueType: 'power_outage',
			hoursAgo: 1.4,
			reporter: 'pw1',
			description: 'Whole street dark since before 7',
			jitter: [0.002, -0.001]
		},
		{
			area: 'Pinewood Gardens',
			issueType: 'power_outage',
			hoursAgo: 1.2,
			reporter: 'pw2',
			source: 'web',
			jitter: [-0.001, 0.002]
		},
		{
			area: 'Pinewood Gardens',
			issueType: 'flickering_power',
			hoursAgo: 0.9,
			reporter: 'pw3',
			description: 'Lights went on and off then dead',
			jitter: [0.001, 0.001]
		},
		{
			area: 'Pinewood Gardens',
			issueType: 'power_outage',
			hoursAgo: 0.4,
			reporter: 'pw4',
			source: 'web',
			jitter: [-0.002, -0.002]
		},

		// --- Carmichael: two reporters so far — "Multiple Reports", not yet verified
		{
			area: 'Carmichael',
			issueType: 'low_voltage',
			hoursAgo: 0.8,
			reporter: 'cm1',
			description: 'Fans running slow, lights dim',
			jitter: [0.001, 0]
		},
		{
			area: 'Carmichael',
			issueType: 'power_outage',
			hoursAgo: 0.5,
			reporter: 'cm2',
			source: 'web',
			jitter: [-0.001, 0.001]
		},

		// --- Fox Hill: verified streetlight cluster (3 reporters)
		{
			area: 'Fox Hill',
			issueType: 'broken_streetlight',
			hoursAgo: 2.6,
			reporter: 'fh1',
			description: 'Corner by the park pitch black',
			jitter: [0.001, 0.001]
		},
		{
			area: 'Fox Hill',
			issueType: 'broken_streetlight',
			hoursAgo: 2.1,
			reporter: 'fh2',
			source: 'web',
			jitter: [-0.001, 0]
		},
		{
			area: 'Fox Hill',
			issueType: 'broken_streetlight',
			hoursAgo: 1.5,
			reporter: 'fh3',
			jitter: [0, -0.001]
		},

		// --- Appliance damage in Pinewood — corroborates against the outage there
		{
			area: 'Pinewood Gardens',
			issueType: 'appliance_damage',
			hoursAgo: 0.3,
			reporter: 'pw5',
			source: 'web',
			description: 'Fridge compressor stopped after the surge'
		},

		// --- Scattered singles around town
		{
			area: 'Cable Beach',
			issueType: 'flickering_power',
			hoursAgo: 0.6,
			reporter: 'cb1',
			jitter: [0.001, 0.002]
		},
		{
			area: 'Elizabeth Estates',
			issueType: 'broken_streetlight',
			hoursAgo: 1.1,
			reporter: 'ee1',
			description: 'Two poles out on the main road',
			jitter: [-0.001, 0.001]
		},
		{
			area: 'South Beach',
			issueType: 'power_outage',
			hoursAgo: 0.2,
			reporter: 'sb1',
			source: 'web',
			jitter: [0.002, 0]
		},
		{
			area: 'Gladstone Road',
			issueType: 'grid_issue',
			hoursAgo: 2.9,
			reporter: 'gr1',
			description: 'Transformer humming loud, sparks earlier',
			jitter: [0, 0.001]
		},

		// --- Nassau Village: restored earlier today (3 reporters, resolved)
		{
			area: 'Nassau Village',
			issueType: 'power_outage',
			hoursAgo: 9.5,
			reporter: 'nv1',
			status: 'resolved',
			jitter: [0.001, 0]
		},
		{
			area: 'Nassau Village',
			issueType: 'power_outage',
			hoursAgo: 9.1,
			reporter: 'nv2',
			source: 'web',
			status: 'resolved',
			jitter: [-0.001, 0.001]
		},
		{
			area: 'Nassau Village',
			issueType: 'flickering_power',
			hoursAgo: 8.7,
			reporter: 'nv3',
			status: 'resolved',
			jitter: [0.001, -0.001]
		},

		// --- Golden Gates: resolved streetlight fix yesterday-ish
		{
			area: 'Golden Gates',
			issueType: 'broken_streetlight',
			hoursAgo: 11.5,
			reporter: 'gg1',
			status: 'resolved',
			jitter: [0, 0.001]
		},
		{
			area: 'Golden Gates',
			issueType: 'broken_streetlight',
			hoursAgo: 11.0,
			reporter: 'gg2',
			source: 'web',
			status: 'resolved',
			jitter: [0.001, 0]
		},
		{
			area: 'Golden Gates',
			issueType: 'broken_streetlight',
			hoursAgo: 10.6,
			reporter: 'gg3',
			status: 'resolved',
			jitter: [-0.001, -0.001]
		}
	];

	return specs.map((s) => makeSeedReport(s, now));
}
