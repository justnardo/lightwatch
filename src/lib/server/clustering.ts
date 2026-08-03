/**
 * Clustering engine — TypeScript mirror of supabase/migrations/0003_clustering.sql.
 *
 * Used by the DemoProvider so demo mode behaves exactly like production:
 * - clusters form per (island, area, issue_family) within a rolling window
 * - verification is driven by DISTINCT reporters, never raw submissions
 * - appliance damage never forms clusters; it corroborates against an
 *   overlapping power_loss event instead (proof-of-event for future claims)
 */

import {
	CLUSTER_WINDOW_HOURS,
	RESOLVED_VISIBLE_HOURS,
	roundCoord,
	VERIFY_THRESHOLD
} from '$lib/constants';
import type { OutageEvent, Report } from '$lib/types';

const WINDOW_MS = CLUSTER_WINDOW_HOURS * 3600_000;
/** An event quiet for a full cluster window (3h) is probably restored… */
const QUIET_MS = WINDOW_MS;
/** …and quiet for 2× the window (6h) is expired. Most BPL restorations land
 * within 1–3 hours, so longer thresholds left finished outages on the map
 * for half a day. */
const EXPIRE_MS = 2 * WINDOW_MS;
/** Damage corroboration: outage activity within 12h of the damage report. */
const CORROBORATION_MS = 12 * 3600_000;
/** Resolved markers linger this long, then leave the map. */
const RESOLVED_MS = RESOLVED_VISIBLE_HOURS * 3600_000;

const OPEN_STATUSES = new Set(['active', 'monitoring', 'possibly_restored']);

/**
 * Find the open event this report should join: same island + area +
 * issue_family, still receiving reports within the cluster window.
 * Appliance damage never joins an event this way.
 */
export function assignToEvent(
	report: Report,
	events: OutageEvent[],
	now: Date
): OutageEvent | null {
	if (report.issueFamily === 'appliance_damage') return null;
	return (
		events.find(
			(e) =>
				OPEN_STATUSES.has(e.status) &&
				e.issueFamily === report.issueFamily &&
				e.island === report.island &&
				e.area === report.area &&
				e.lastReportedAt !== null &&
				now.getTime() - new Date(e.lastReportedAt).getTime() <= WINDOW_MS
		) ?? null
	);
}

/**
 * Recompute an event's rollups from its non-hidden member reports and
 * promote to 'active' (verified) once enough DISTINCT reporters contribute.
 * Resolved/expired states are never demoted, and a quiet 'possibly_restored'
 * event stays demoted — only member evidence fresher than the demotion
 * threshold revives it. Without that, a recompute pass right after the
 * expiry pass would flip a demoted cluster straight back to a live status.
 */
export function recomputeEvent(
	event: OutageEvent,
	members: Report[],
	now: Date = new Date()
): OutageEvent {
	// Rollups count outage EVIDENCE only: hidden reports, corroborated
	// appliance-damage reports (linked for claims, not testimony), and
	// restoration signals (status 'resolved') must not verify, extend, or
	// re-center the cluster.
	const visible = members.filter(
		(r) => !r.isHidden && r.issueFamily !== 'appliance_damage' && r.status !== 'resolved'
	);

	const typeCounts = new Map<string, number>();
	const reporters = new Set<string>();
	let latSum = 0;
	let lngSum = 0;
	let coordCount = 0;
	let first: string | null = null;
	let last: string | null = null;

	for (const r of visible) {
		reporters.add(r.sessionId);
		typeCounts.set(r.issueType, (typeCounts.get(r.issueType) ?? 0) + 1);
		// Only device-located reports position the cluster. Fallback and
		// anchored coordinates are display guesses (island/area centroid, the
		// cluster's own centre) — averaging them in would drag the cluster
		// toward places nobody actually reported from.
		if (r.latitude !== null && r.longitude !== null && r.locationSource === 'device') {
			latSum += r.latitude;
			lngSum += r.longitude;
			coordCount += 1;
		}
		if (first === null || r.createdAt < first) first = r.createdAt;
		if (last === null || r.createdAt > last) last = r.createdAt;
	}

	let dominant: OutageEvent['dominantIssueType'] = event.dominantIssueType;
	let best = 0;
	for (const [type, count] of typeCounts) {
		if (count > best) {
			best = count;
			dominant = type as OutageEvent['dominantIssueType'];
		}
	}

	const terminal = event.status === 'resolved' || event.status === 'expired';
	const stillQuiet =
		event.status === 'possibly_restored' &&
		(last === null || now.getTime() - new Date(last).getTime() >= QUIET_MS);
	return {
		...event,
		reportCount: visible.length,
		uniqueReporterCount: reporters.size,
		firstReportedAt: first,
		lastReportedAt: last,
		dominantIssueType: dominant,
		// Rounded like any other public coordinate. A cluster holding a single
		// report has that reporter's own fix as its centre, so an unrounded
		// centre would publish the ~1 m position the report itself withholds.
		centerLatitude: coordCount > 0 ? roundCoord(latSum / coordCount) : event.centerLatitude,
		centerLongitude: coordCount > 0 ? roundCoord(lngSum / coordCount) : event.centerLongitude,
		status:
			terminal || stillQuiet
				? event.status
				: reporters.size >= VERIFY_THRESHOLD
					? 'active'
					: 'monitoring'
	};
}

/**
 * Link an appliance-damage report to a corroborating power_loss event in the
 * same island + area with activity within 12h. Returns the event or null.
 */
export function corroborateDamage(
	report: Report,
	events: OutageEvent[],
	now: Date
): OutageEvent | null {
	if (report.issueFamily !== 'appliance_damage') return null;
	const reportTime = new Date(report.createdAt).getTime() || now.getTime();
	return (
		events.find(
			(e) =>
				e.issueFamily === 'power_loss' &&
				e.status !== 'expired' &&
				e.island === report.island &&
				e.area === report.area &&
				e.lastReportedAt !== null &&
				Math.abs(reportTime - new Date(e.lastReportedAt).getTime()) <= CORROBORATION_MS
		) ?? null
	);
}

/**
 * Expiry pass (mirrors expire_stale_reports): reports past their TTL become
 * 'expired'; open events quiet for a full cluster window become
 * 'possibly_restored', and quiet for 2× the window become 'expired'.
 * Resolved reports and events stay visible for RESOLVED_VISIBLE_HOURS after
 * resolution, then expire off the map.
 */
export function expireStale(reports: Report[], events: OutageEvent[], now: Date): void {
	const nowMs = now.getTime();

	for (const r of reports) {
		if (r.status === 'reported' && new Date(r.expiresAt).getTime() <= nowMs) {
			r.status = 'expired';
			r.updatedAt = now.toISOString();
		} else if (
			(r.status === 'resolved' || r.status === 'possibly_restored') &&
			nowMs - new Date(r.updatedAt).getTime() >= RESOLVED_MS
		) {
			r.status = 'expired';
			r.updatedAt = now.toISOString();
		}
	}

	for (const e of events) {
		// A moderator "confirmed ongoing" hold suspends all auto-expiry while
		// it's live. Once it lapses, normal expiry resumes from here.
		if (e.heldUntil !== null && new Date(e.heldUntil).getTime() > nowMs) continue;

		if (e.status === 'resolved') {
			const resolvedAt = e.resolvedAt ?? e.lastReportedAt;
			if (resolvedAt !== null && nowMs - new Date(resolvedAt).getTime() >= RESOLVED_MS) {
				e.status = 'expired';
			}
			continue;
		}
		if (e.status !== 'active' && e.status !== 'monitoring' && e.status !== 'possibly_restored') {
			continue;
		}
		if (e.lastReportedAt === null) continue;
		const quiet = nowMs - new Date(e.lastReportedAt).getTime();
		if (quiet >= EXPIRE_MS) {
			e.status = 'expired';
		} else if (quiet >= QUIET_MS && e.status !== 'possibly_restored') {
			e.status = 'possibly_restored';
		}
	}
}
