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
			issueType: 'power_cycling',
			hoursAgo: 0.6,
			reporter: 'pw5',
			description: 'Current keeps cutting off and coming right back, fridge clicking',
			jitter: [0.002, 0.002]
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
			hoursAgo: 5.5,
			reporter: 'nv1',
			status: 'resolved',
			jitter: [0.001, 0]
		},
		{
			area: 'Nassau Village',
			issueType: 'power_outage',
			hoursAgo: 5.1,
			reporter: 'nv2',
			source: 'web',
			status: 'resolved',
			jitter: [-0.001, 0.001]
		},
		{
			area: 'Nassau Village',
			issueType: 'flickering_power',
			hoursAgo: 4.7,
			reporter: 'nv3',
			status: 'resolved',
			jitter: [0.001, -0.001]
		},

		// --- Golden Gates: streetlight fix resolved a few hours ago
		{
			area: 'Golden Gates',
			issueType: 'broken_streetlight',
			hoursAgo: 5.9,
			reporter: 'gg1',
			status: 'resolved',
			jitter: [0, 0.001]
		},
		{
			area: 'Golden Gates',
			issueType: 'broken_streetlight',
			hoursAgo: 5.4,
			reporter: 'gg2',
			source: 'web',
			status: 'resolved',
			jitter: [0.001, 0]
		},
		{
			area: 'Golden Gates',
			issueType: 'broken_streetlight',
			hoursAgo: 5.0,
			reporter: 'gg3',
			status: 'resolved',
			jitter: [-0.001, -0.001]
		}
	];

	return specs.map((s) => makeSeedReport(s, now));
}

/**
 * ~30 days of historical activity so the /history page has real shape in demo
 * mode. Deterministic (fixed-seed PRNG) so tests are stable across runs.
 * These flow through the same clustering pipeline as everything else; their
 * reports/events expire off the live map on the first maintenance pass but
 * stay in the record — which is exactly what history aggregates.
 */
export function buildHistorySeedReports(now: Date): Report[] {
	// mulberry32 — tiny deterministic PRNG.
	let state = 242;
	const rand = () => {
		state |= 0;
		state = (state + 0x6d2b79f5) | 0;
		let t = Math.imul(state ^ (state >>> 15), 1 | state);
		t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
		return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
	};
	const pick = <T>(arr: readonly T[]): T => arr[Math.floor(rand() * arr.length)];

	const npAreas = [
		'Pinewood Gardens',
		'Carmichael',
		'Fox Hill',
		'Cable Beach',
		'Elizabeth Estates',
		'Nassau Village',
		'South Beach',
		'Golden Gates',
		'Englerston',
		'Marathon',
		'Yamacraw',
		'Winton'
	] as const;
	const familyIslands = [
		{ island: 'Exuma', area: 'George Town' },
		{ island: 'Abaco', area: 'Marsh Harbour' },
		{ island: 'Eleuthera', area: 'Governor’s Harbour' },
		{ island: 'Andros', area: 'Fresh Creek' }
	] as const;
	const powerTypes = [
		'power_outage',
		'power_outage',
		'power_cycling',
		'flickering_power',
		'low_voltage'
	] as const;

	const reports: Report[] = [];
	// Day 3 → 30 back (the recent-activity seed covers the last ~48h).
	for (let day = 3; day <= 30; day++) {
		const incidents = 1 + Math.floor(rand() * 3); // 1–3 incidents per day
		for (let i = 0; i < incidents; i++) {
			const onFamilyIsland = rand() < 0.2;
			const spot = onFamilyIsland
				? pick(familyIslands)
				: { island: 'New Providence', area: pick(npAreas) };
			const roll = rand();
			const issueType =
				roll < 0.72 ? pick(powerTypes) : roll < 0.92 ? 'broken_streetlight' : 'appliance_damage';
			const reporters = 1 + Math.floor(rand() * 5); // 1–5 distinct reporters
			const startHoursAgo = day * 24 + rand() * 14; // some hour of that day
			for (let p = 0; p < reporters; p++) {
				seq += 1;
				const created = new Date(
					now.getTime() - (startHoursAgo - p * (0.3 + rand() * 0.8)) * 3600_000
				);
				reports.push({
					id: `hist-${seq}`,
					sessionId: `hist-session-d${day}i${i}p${p}`,
					source: rand() < 0.6 ? 'whatsapp' : 'web',
					issueType,
					issueFamily: familyOf(issueType),
					outageEventId: null,
					island: spot.island,
					area: spot.area,
					latitude: null,
					longitude: null,
					description: null,
					status: 'reported',
					photoUrls: [],
					createdAt: created.toISOString(),
					updatedAt: created.toISOString(),
					expiresAt: new Date(created.getTime() + REPORT_TTL_HOURS * 3600_000).toISOString(),
					isFlagged: false,
					isHidden: false
				});
			}
		}
	}
	return reports;
}
