/**
 * Growth metrics — TypeScript mirror of growth_metrics() in
 * supabase/migrations/0018_growth_metrics.sql. The DemoProvider uses it so
 * demo mode shows the same numbers production would. Keep the two in sync.
 */

import { RESTORED_PREFIX, VERIFY_THRESHOLD } from '$lib/constants';
import type { GrowthMetrics, OutageEvent, Report } from '$lib/types';

/** Calendar day in Nassau — how unclustered reports are told apart. */
function nassauDay(iso: string): string {
	return new Date(iso).toLocaleDateString('en-CA', { timeZone: 'America/Nassau' });
}

function median(values: number[]): number | null {
	if (values.length === 0) return null;
	const sorted = [...values].sort((a, b) => a - b);
	const mid = Math.floor(sorted.length / 2);
	// percentile_cont(0.5): average the two middle values on an even count.
	return sorted.length % 2 === 1 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

export function computeGrowthMetrics(
	reports: Report[],
	events: OutageEvent[],
	days: number,
	now: Date = new Date()
): GrowthMetrics {
	// Calendar-aligned UTC window, same as history_stats / getAdminAnalytics.
	const since = now.getTime() - (now.getTime() % 86_400_000) - (days - 1) * 86_400_000;
	const inPeriod = (iso: string) => new Date(iso).getTime() >= since;

	// Reporter-bearing reports: visible, attributable, not restoration signals.
	const all = reports.filter(
		(r) => !r.isHidden && r.sessionId && !(r.description ?? '').startsWith(RESTORED_PREFIX)
	);
	const periodReporters = new Set(all.filter((r) => inPeriod(r.createdAt)).map((r) => r.sessionId));

	const firstAt = new Map<string, number>();
	const outages = new Map<string, Set<string>>();
	for (const r of all) {
		if (!periodReporters.has(r.sessionId)) continue;
		const t = new Date(r.createdAt).getTime();
		firstAt.set(r.sessionId, Math.min(firstAt.get(r.sessionId) ?? Infinity, t));
		const key = r.outageEventId ?? `day:${nassauDay(r.createdAt)}`;
		if (!outages.has(r.sessionId)) outages.set(r.sessionId, new Set());
		outages.get(r.sessionId)!.add(key);
	}

	const verifyMinutes: number[] = [];
	for (const e of events) {
		if (!e.firstReportedAt || !inPeriod(e.firstReportedAt)) continue;
		if (e.uniqueReporterCount < VERIFY_THRESHOLD) continue;
		const firstBySession = new Map<string, number>();
		for (const r of all) {
			if (r.outageEventId !== e.id) continue;
			// Corroborating damage reports attach to the event but never count
			// toward verification, so they can't be the report that verifies it.
			if (r.issueFamily === 'appliance_damage') continue;
			const t = new Date(r.createdAt).getTime();
			firstBySession.set(r.sessionId, Math.min(firstBySession.get(r.sessionId) ?? Infinity, t));
		}
		const ordered = [...firstBySession.values()].sort((a, b) => a - b);
		const verifiedAt = ordered[VERIFY_THRESHOLD - 1];
		const start = new Date(e.firstReportedAt).getTime();
		if (verifiedAt !== undefined && verifiedAt >= start) {
			verifyMinutes.push((verifiedAt - start) / 60_000);
		}
	}

	const channelCounts = new Map<GrowthMetrics['byChannel'][number]['channel'], number>();
	for (const r of reports) {
		if (r.isHidden || !inPeriod(r.createdAt)) continue;
		const channel = r.acqChannel ?? 'unknown';
		channelCounts.set(channel, (channelCounts.get(channel) ?? 0) + 1);
	}

	return {
		uniqueReporters: periodReporters.size,
		newReporters: [...firstAt.values()].filter((t) => t >= since).length,
		repeatReporters: [...outages.values()].filter((s) => s.size >= 2).length,
		verifiedMeasured: verifyMinutes.length,
		medianMinutesToVerify: median(verifyMinutes),
		byChannel: [...channelCounts.entries()]
			.map(([channel, count]) => ({ channel, count }))
			.sort((a, b) => b.count - a.count || a.channel.localeCompare(b.channel))
	};
}
