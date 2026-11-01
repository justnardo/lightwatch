/**
 * DemoProvider — fully functional in-memory backend.
 *
 * Runs when no Supabase credentials are configured. Seeded with realistic
 * New Providence activity and driven by the same clustering rules as the
 * production SQL (via src/lib/server/clustering.ts). State lives for the
 * lifetime of the server process.
 */

import {
	fallbackCoords,
	familyOf,
	REPORT_TTL_HOURS,
	RESTORED_PREFIX,
	roundCoord,
	VERIFY_THRESHOLD
} from '$lib/constants';
import type {
	AdminAnalytics,
	AreaAlert,
	AreaFollower,
	AreaStat,
	ContactMessage,
	EventStatus,
	HistoryStats,
	IssueFamily,
	NewReportInput,
	Notice,
	OutageEvent,
	PublicReport,
	PushSubscriptionJson,
	Report,
	ReportedArea,
	ReportStatus,
	WhatsAppSession
} from '$lib/types';
import { attributionForReport } from '$lib/attribution';
import { alertKindFor } from '../alerts';
import { computeGrowthMetrics } from '../growth';
import { assignToEvent, corroborateDamage, expireStale, recomputeEvent } from '../clustering';
import type { DataProvider } from './provider';
import { buildHistorySeedReports, buildSeedReports } from './seed';

function toPublic(r: Report): PublicReport {
	return {
		id: r.id,
		issueType: r.issueType,
		issueFamily: r.issueFamily,
		outageEventId: r.outageEventId,
		island: r.island,
		area: r.area,
		latitude: r.latitude === null ? null : roundCoord(r.latitude),
		longitude: r.longitude === null ? null : roundCoord(r.longitude),
		description: r.description,
		status: r.status,
		createdAt: r.createdAt
	};
}

export class DemoProvider implements DataProvider {
	readonly mode = 'demo' as const;

	private reports: Report[] = [];
	private events: OutageEvent[] = [];
	/** Idempotency key → report id, mirroring the unique index in migration 0013. */
	private clientReportIds = new Map<string, string>();
	private waSessions = new Map<string, WhatsAppSession>();
	private eventSeq = 0;

	constructor() {
		// Feed the seed through the real pipeline (oldest first) so clusters,
		// verification, and corroboration all come from production logic.
		// History seeds give the /history page ~30 days of shape in demo mode.
		const now = new Date();
		const seeds = [...buildHistorySeedReports(now), ...buildSeedReports(now)].sort((a, b) =>
			a.createdAt.localeCompare(b.createdAt)
		);
		for (const seed of seeds) {
			this.ingest(seed, new Date(seed.createdAt));
		}
		// Seeded "resolved" reports should resolve their events too.
		for (const event of this.events) {
			const members = this.membersOf(event.id);
			if (members.length > 0 && members.every((m) => m.status === 'resolved')) {
				event.status = 'resolved';
				event.resolvedAt = new Date().toISOString();
			}
		}
		// Demo followers — WhatsApp numbers and web-push devices spread across
		// the seeded areas, so the admin Alerts tab has real shape in demo mode.
		const followerSeed: Array<[phone: string, area: string, ageDays: number]> = [
			['+12425550101', 'Pinewood Gardens', 21],
			['+12425550102', 'Pinewood Gardens', 9],
			['push:3f9c2b7a41d8e650', 'Pinewood Gardens', 2],
			['+12425550103', 'Carmichael', 14],
			['push:a81f0d4c9e2b7356', 'Carmichael', 1],
			['+12425550104', 'Cable Beach', 6],
			['push:5e07c3a2f6d1b984', 'Elizabeth Estates', 4]
		];
		this.followers = followerSeed.map(([phone, area, ageDays], i) => ({
			id: `demo-follower-${i + 1}`,
			phone,
			island: 'New Providence',
			area,
			createdAt: new Date(now.getTime() - ageDays * 86_400_000).toISOString()
		}));
	}

	// ---- area alerts ---------------------------------------------------------

	private followers: AreaFollower[] = [];
	private pushSubscriptions = new Map<string, PushSubscriptionJson>();
	/** Full alert history; sentAt === null means still waiting in the outbox. */
	private alerts: AreaAlert[] = [];
	/** At-most-once per (event, phone, kind), even if statuses flap. */
	private sentAlertKeys = new Set<string>();

	private statusSnapshot(): Map<string, EventStatus> {
		return new Map(this.events.map((e) => [e.id, e.status]));
	}

	/** Compare event statuses against a snapshot and queue follower alerts. */
	private enqueueAlerts(before: Map<string, EventStatus>): void {
		for (const e of this.events) {
			const kind = alertKindFor(before.get(e.id), e.status);
			if (!kind) continue;
			for (const f of this.followers) {
				if (f.island !== e.island || f.area !== e.area) continue;
				const key = `${e.id}|${f.phone}|${kind}`;
				if (this.sentAlertKeys.has(key)) continue;
				this.sentAlertKeys.add(key);
				this.alerts.push({
					id: crypto.randomUUID(),
					eventId: e.id,
					phone: f.phone,
					island: e.island,
					area: e.area,
					kind,
					issueType: e.dominantIssueType,
					note: null,
					createdAt: new Date().toISOString(),
					sentAt: null
				});
			}
		}
	}

	async followArea(phone: string, island: string, area: string): Promise<void> {
		if (await this.isFollowing(phone, island, area)) return;
		this.followers.push({
			id: crypto.randomUUID(),
			phone,
			island,
			area,
			createdAt: new Date().toISOString()
		});
	}

	async unfollowAll(phone: string): Promise<void> {
		this.followers = this.followers.filter((f) => f.phone !== phone);
	}

	async unfollowAreaByPhone(phone: string, island: string, area: string): Promise<void> {
		this.followers = this.followers.filter(
			(f) => !(f.phone === phone && f.island === island && f.area === area)
		);
	}

	async isFollowing(phone: string, island: string, area: string): Promise<boolean> {
		return this.followers.some((f) => f.phone === phone && f.island === island && f.area === area);
	}

	async savePushSubscription(id: string, subscription: PushSubscriptionJson): Promise<void> {
		this.pushSubscriptions.set(id, subscription);
	}

	async getPushSubscription(id: string): Promise<PushSubscriptionJson | null> {
		return this.pushSubscriptions.get(id) ?? null;
	}

	async deletePushSubscription(id: string): Promise<void> {
		this.pushSubscriptions.delete(id);
	}

	async takePendingAlerts(limit: number): Promise<AreaAlert[]> {
		const pending = this.alerts.filter((a) => a.sentAt === null).slice(0, limit);
		const now = new Date().toISOString();
		for (const alert of pending) alert.sentAt = now;
		return pending;
	}

	async requeueAlert(id: string): Promise<void> {
		const alert = this.alerts.find((a) => a.id === id);
		if (!alert) return;
		// Bounded: after 3 total attempts the alert stays consumed.
		if ((alert.attempts ?? 0) >= 2) return;
		alert.attempts = (alert.attempts ?? 0) + 1;
		alert.sentAt = null;
	}

	async listFollowers(): Promise<AreaFollower[]> {
		return [...this.followers].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
	}

	async unfollowArea(followerId: string): Promise<void> {
		this.followers = this.followers.filter((f) => f.id !== followerId);
	}

	async listRecentAlerts(limit: number): Promise<AreaAlert[]> {
		return [...this.alerts].sort((a, b) => b.createdAt.localeCompare(a.createdAt)).slice(0, limit);
	}

	async holdEvent(id: string, hours: number): Promise<void> {
		const event = this.events.find((e) => e.id === id);
		if (!event) return;
		event.heldUntil = new Date(Date.now() + hours * 3600_000).toISOString();
		// A hold asserts the outage is ongoing, so pull a terminal cluster back
		// onto the map (the map hides expired events entirely) — this is the
		// long-outage recovery case the tool exists for.
		if (event.status === 'expired' || event.status === 'resolved') {
			event.status = 'monitoring';
			event.resolvedAt = null;
		}
	}

	async releaseHold(id: string): Promise<void> {
		const event = this.events.find((e) => e.id === id);
		if (event) event.heldUntil = null;
	}

	async setModeratorNote(id: string, note: string, notify: boolean): Promise<void> {
		const event = this.events.find((e) => e.id === id);
		if (!event) return;
		const trimmed = note.trim();
		event.moderatorNote = trimmed.length > 0 ? trimmed : null;
		event.moderatorNoteAt = trimmed.length > 0 ? new Date().toISOString() : null;
		// Moderator updates are intentional and repeatable, so they bypass the
		// per-(event,phone,kind) dedup that guards automatic status alerts.
		if (notify && event.moderatorNote) {
			for (const f of this.followers) {
				if (f.island !== event.island || f.area !== event.area) continue;
				this.alerts.push({
					id: crypto.randomUUID(),
					eventId: event.id,
					phone: f.phone,
					island: event.island,
					area: event.area,
					kind: 'moderator_update',
					issueType: event.dominantIssueType,
					note: event.moderatorNote,
					createdAt: new Date().toISOString(),
					sentAt: null
				});
			}
		}
	}

	// ---- internal pipeline -------------------------------------------------

	private membersOf(eventId: string): Report[] {
		return this.reports.filter((r) => r.outageEventId === eventId);
	}

	private replaceEvent(updated: OutageEvent): void {
		const i = this.events.findIndex((e) => e.id === updated.id);
		if (i >= 0) this.events[i] = updated;
	}

	/** Insert a report, run cluster assignment/corroboration, recompute rollups. */
	private ingest(report: Report, now: Date): OutageEvent | null {
		this.reports.push(report);

		if (report.issueFamily === 'appliance_damage') {
			const linked = corroborateDamage(report, this.events, now);
			if (linked) report.outageEventId = linked.id;
			return linked;
		}

		let event = assignToEvent(report, this.events, now);
		// A no-GPS report joining an existing cluster is someone saying "same
		// outage as this one" — pin it to the cluster it confirms, not to the
		// island-centroid guess (which for a free-text area can sit kilometres
		// from the outage; the Mermaid Blvd confirm landed mid-Nassau).
		if (event && report.locationSource !== 'device' && event.centerLatitude !== null) {
			report.latitude = event.centerLatitude;
			report.longitude = event.centerLongitude;
			report.locationSource = 'anchor';
		}
		// A restoration signal attaches to an open cluster (so it's visible in
		// context) but never starts one — "power came back" with no known
		// outage is not an outage.
		if (!event && report.status === 'resolved') {
			return null;
		}
		if (!event) {
			this.eventSeq += 1;
			event = {
				id: `event-${this.eventSeq}`,
				island: report.island,
				area: report.area,
				// A brand-new cluster's centre IS this one reporter's fix, so it must
				// be rounded like any other published coordinate.
				centerLatitude: report.latitude === null ? null : roundCoord(report.latitude),
				centerLongitude: report.longitude === null ? null : roundCoord(report.longitude),
				issueFamily: report.issueFamily as 'power_loss' | 'streetlight',
				dominantIssueType: report.issueType,
				status: 'monitoring',
				reportCount: 0,
				uniqueReporterCount: 0,
				firstReportedAt: report.createdAt,
				lastReportedAt: report.createdAt,
				resolvedAt: null,
				heldUntil: null,
				moderatorNote: null,
				moderatorNoteAt: null
			};
			this.events.push(event);
		}
		report.outageEventId = event.id;
		const updated = recomputeEvent(event, this.membersOf(event.id));
		this.replaceEvent(updated);
		return updated;
	}

	// ---- public read surfaces ----------------------------------------------

	async listPublicReports(): Promise<PublicReport[]> {
		return this.reports
			.filter((r) => !r.isHidden && r.status !== 'expired')
			.sort((a, b) => b.createdAt.localeCompare(a.createdAt))
			.map(toPublic);
	}

	async listOutageEvents(): Promise<OutageEvent[]> {
		return [...this.events].sort((a, b) =>
			(b.lastReportedAt ?? '').localeCompare(a.lastReportedAt ?? '')
		);
	}

	async getAreaStats(): Promise<AreaStat[]> {
		const byArea = new Map<string, AreaStat>();
		for (const r of this.reports) {
			if (r.isHidden) continue;
			const key = `${r.island}|${r.area}`;
			const stat = byArea.get(key) ?? {
				island: r.island,
				area: r.area,
				totalReports: 0,
				activeReports: 0,
				resolvedReports: 0,
				applianceDamageReports: 0,
				lastReportedAt: null
			};
			stat.totalReports += 1;
			if (r.status === 'reported') stat.activeReports += 1;
			if (r.status === 'resolved') stat.resolvedReports += 1;
			if (r.issueType === 'appliance_damage') stat.applianceDamageReports += 1;
			if (stat.lastReportedAt === null || r.createdAt > stat.lastReportedAt) {
				stat.lastReportedAt = r.createdAt;
			}
			byArea.set(key, stat);
		}
		return [...byArea.values()].sort((a, b) => b.totalReports - a.totalReports);
	}

	async listReportedAreas(): Promise<ReportedArea[]> {
		// Mirrors reported_areas() in 0016: every distinct non-hidden
		// island/area, over the whole record and with no cap.
		const seen = new Map<string, ReportedArea>();
		for (const r of this.reports) {
			if (r.isHidden) continue;
			seen.set(`${r.island}|${r.area}`, { island: r.island, area: r.area });
		}
		return [...seen.values()];
	}

	async getHistoryStats(days: number): Promise<HistoryStats> {
		const now = Date.now();
		// Calendar-aligned window (UTC): today plus the previous N-1 full days,
		// so every report in the period has a matching daily bucket and the
		// chart always sums to the KPI total. Mirrors 0009_history_stats.sql.
		const todayStart = new Date(now).setUTCHours(0, 0, 0, 0);
		const since = todayStart - (days - 1) * 86_400_000;
		const inPeriod = this.reports.filter(
			(r) => !r.isHidden && new Date(r.createdAt).getTime() >= since
		);

		// Daily buckets, zero-filled oldest → today, keyed from the same
		// day-aligned anchor as the window so keys and filter can't diverge.
		const byDay = new Map<string, { powerLoss: number; streetlight: number; applianceDamage: number }>();
		for (let i = days - 1; i >= 0; i--) {
			byDay.set(new Date(todayStart - i * 86_400_000).toISOString().slice(0, 10), {
				powerLoss: 0,
				streetlight: 0,
				applianceDamage: 0
			});
		}
		for (const r of inPeriod) {
			const bucket = byDay.get(r.createdAt.slice(0, 10));
			if (!bucket) continue;
			if (r.issueFamily === 'power_loss') bucket.powerLoss += 1;
			else if (r.issueFamily === 'streetlight') bucket.streetlight += 1;
			else bucket.applianceDamage += 1;
		}

		// Events whose life started in the period. uniqueReporterCount >= the
		// verify threshold is the engine's own definition of "was verified".
		const periodEvents = this.events.filter(
			(e) => e.firstReportedAt !== null && new Date(e.firstReportedAt).getTime() >= since
		);
		const verified = periodEvents.filter((e) => e.uniqueReporterCount >= VERIFY_THRESHOLD);

		// Approximate outage duration for verified outages that have closed:
		// resolved → first report to resolution; expired → first to last report.
		const durations = verified
			.map((e) => {
				const start = new Date(e.firstReportedAt!).getTime();
				const end =
					e.status === 'resolved' && e.resolvedAt
						? new Date(e.resolvedAt).getTime()
						: e.status === 'expired' && e.lastReportedAt
							? new Date(e.lastReportedAt).getTime()
							: null;
				return end !== null && end > start ? (end - start) / 3600_000 : null;
			})
			.filter((h): h is number => h !== null)
			.sort((a, b) => a - b);
		const medianOutageHours =
			durations.length === 0
				? null
				: durations.length % 2 === 1
					? durations[(durations.length - 1) / 2]
					: (durations[durations.length / 2 - 1] + durations[durations.length / 2]) / 2;

		// Most-reported areas.
		const areaMap = new Map<
			string,
			{ island: string; area: string; reports: number; verifiedEvents: number; lastReportAt: string | null }
		>();
		for (const r of inPeriod) {
			const key = `${r.island}|${r.area}`;
			const entry = areaMap.get(key) ?? {
				island: r.island,
				area: r.area,
				reports: 0,
				verifiedEvents: 0,
				lastReportAt: null
			};
			entry.reports += 1;
			if (entry.lastReportAt === null || r.createdAt > entry.lastReportAt) {
				entry.lastReportAt = r.createdAt;
			}
			areaMap.set(key, entry);
		}
		for (const e of verified) {
			const entry = areaMap.get(`${e.island}|${e.area}`);
			if (entry) entry.verifiedEvents += 1;
		}

		return {
			periodDays: days,
			totalReports: inPeriod.length,
			verifiedEvents: verified.length,
			areasAffected: areaMap.size,
			medianOutageHours,
			daily: [...byDay.entries()].map(([date, counts]) => ({ date, ...counts })),
			topAreas: [...areaMap.values()].sort((a, b) => b.reports - a.reports).slice(0, 10)
		};
	}

	// ---- writes --------------------------------------------------------------

	async createReport(
		input: NewReportInput
	): Promise<{ report: PublicReport; event: OutageEvent | null }> {
		const now = new Date();
		// Same idempotency contract as the Supabase provider: a retry of an
		// attempt already stored resolves to that report rather than adding a
		// second one that would be counted as another reporter.
		if (input.clientReportId) {
			const storedId = this.clientReportIds.get(input.clientReportId);
			const stored = storedId ? this.reports.find((r) => r.id === storedId) : undefined;
			if (stored) {
				const event = stored.outageEventId
					? (this.events.find((e) => e.id === stored.outageEventId) ?? null)
					: null;
				return { report: toPublic(stored), event };
			}
		}
		// No device GPS? Anchor the report to its area/island so Family Island
		// reports still show up on the map. ingest() re-anchors to the cluster
		// centre if this report joins an existing event.
		let latitude = input.latitude ?? null;
		let longitude = input.longitude ?? null;
		let locationSource: Report['locationSource'] = 'device';
		if (latitude === null || longitude === null) {
			locationSource = 'area';
			const fallback = fallbackCoords(input.island, input.area);
			if (fallback) [latitude, longitude] = fallback;
		}
		const attribution = attributionForReport(input);
		const report: Report = {
			id: crypto.randomUUID(),
			sessionId: input.sessionId,
			source: input.source,
			issueType: input.issueType,
			issueFamily: familyOf(input.issueType),
			outageEventId: null,
			island: input.island,
			area: input.area,
			latitude,
			longitude,
			locationSource,
			description: input.description ?? null,
			// Restoration signals are visible on the map (green dot) but are
			// stored resolved so they never count as outage evidence.
			status: input.description?.startsWith(RESTORED_PREFIX) ? 'resolved' : 'reported',
			photoUrls: input.photoUrls ?? [],
			createdAt: now.toISOString(),
			updatedAt: now.toISOString(),
			expiresAt: new Date(now.getTime() + REPORT_TTL_HOURS * 3600_000).toISOString(),
			isFlagged: false,
			isHidden: false,
			acqChannel: attribution?.channel ?? null,
			acqDetail: attribution?.detail ?? null
		};
		const before = this.statusSnapshot();
		const event = this.ingest(report, now);
		this.enqueueAlerts(before);
		if (input.clientReportId) this.clientReportIds.set(input.clientReportId, report.id);
		return { report: toPublic(report), event };
	}

	async countRecentReports(sessionId: string, sinceMs: number): Promise<number> {
		return this.reports.filter(
			(r) => r.sessionId === sessionId && new Date(r.createdAt).getTime() >= sinceMs
		).length;
	}

	async recentAreaReportAt(
		sessionId: string,
		island: string,
		area: string,
		issueFamily: IssueFamily,
		sinceIso: string
	): Promise<string | null> {
		const areaLower = area.toLowerCase();
		const matches = this.reports
			.filter(
				(r) =>
					r.sessionId === sessionId &&
					r.island === island &&
					r.issueFamily === issueFamily &&
					r.area.toLowerCase() === areaLower &&
					r.createdAt >= sinceIso &&
					// A hidden report contributes nothing to the public map or the
					// cluster count, so it can't stand in for this person's voice.
					!r.isHidden
			)
			.map((r) => r.createdAt)
			.sort();
		return matches.length > 0 ? matches[matches.length - 1] : null;
	}

	// ---- admin ---------------------------------------------------------------

	async listAdminReports(range?: { fromIso?: string; toIso?: string }): Promise<Report[]> {
		return this.reports
			.filter(
				(r) =>
					(!range?.fromIso || r.createdAt >= range.fromIso) &&
					(!range?.toIso || r.createdAt < range.toIso)
			)
			.sort((a, b) => {
				if (a.isFlagged !== b.isFlagged) return a.isFlagged ? -1 : 1;
				return b.createdAt.localeCompare(a.createdAt);
			});
	}

	async listReportsSince(sinceIso: string): Promise<Report[]> {
		const since = new Date(sinceIso).getTime();
		return this.reports
			.filter((r) => new Date(r.createdAt).getTime() >= since)
			.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
	}

	async getAdminAnalytics(days: number): Promise<AdminAnalytics> {
		// Calendar-aligned UTC window, same as getHistoryStats, so the KPI
		// tiles and by-channel counts shown together sum to the same total.
		const todayStart = new Date().setUTCHours(0, 0, 0, 0);
		const since = todayStart - (days - 1) * 86_400_000;
		const inPeriod = this.reports.filter((r) => new Date(r.createdAt).getTime() >= since);

		const sourceCounts = new Map<Report['source'], number>();
		let flagged = 0;
		let hidden = 0;
		for (const r of inPeriod) {
			sourceCounts.set(r.source, (sourceCounts.get(r.source) ?? 0) + 1);
			if (r.isFlagged) flagged += 1;
			if (r.isHidden) hidden += 1;
		}

		const alertsSent = this.alerts.filter(
			(a) => a.sentAt !== null && new Date(a.createdAt).getTime() >= since
		).length;
		const alertsPending = this.alerts.filter((a) => a.sentAt === null).length;

		return {
			periodDays: days,
			bySource: [...sourceCounts.entries()]
				.map(([source, count]) => ({ source, count }))
				.sort((a, b) => b.count - a.count),
			flagged,
			hidden,
			followers: this.followers.length,
			newFollowers: this.followers.filter((f) => new Date(f.createdAt).getTime() >= since)
				.length,
			alertsSent,
			alertsPending,
			growth: computeGrowthMetrics(this.reports, this.events, days)
		};
	}

	private touchEventOf(report: Report): void {
		if (!report.outageEventId) return;
		const event = this.events.find((e) => e.id === report.outageEventId);
		if (event) this.replaceEvent(recomputeEvent(event, this.membersOf(event.id)));
	}

	async setReportStatus(id: string, status: ReportStatus): Promise<void> {
		const report = this.reports.find((r) => r.id === id);
		if (!report) return;
		const before = this.statusSnapshot();
		report.status = status;
		report.updatedAt = new Date().toISOString();
		this.touchEventOf(report);
		this.enqueueAlerts(before);
	}

	async setReportHidden(id: string, hidden: boolean): Promise<void> {
		const report = this.reports.find((r) => r.id === id);
		if (!report) return;
		const before = this.statusSnapshot();
		report.isHidden = hidden;
		report.updatedAt = new Date().toISOString();
		this.touchEventOf(report);
		this.enqueueAlerts(before);
	}

	async setReportFlagged(id: string, flagged: boolean): Promise<void> {
		const report = this.reports.find((r) => r.id === id);
		if (!report) return;
		report.isFlagged = flagged;
		report.updatedAt = new Date().toISOString();
	}

	async setEventStatus(id: string, status: EventStatus): Promise<void> {
		const event = this.events.find((e) => e.id === id);
		if (!event) return;
		const before = this.statusSnapshot();
		event.status = status;
		// The outage is over — a "confirmed ongoing" hold no longer applies.
		if (status === 'resolved' || status === 'expired') event.heldUntil = null;
		if (status === 'resolved') {
			event.resolvedAt = new Date().toISOString();
			for (const member of this.membersOf(id)) {
				if (member.status === 'reported') member.status = 'resolved';
			}
		}
		this.enqueueAlerts(before);
	}

	// ---- notices ----------------------------------------------------------------

	private notices: Notice[] = [
		{
			id: 'notice-demo-1',
			text: 'BPL advisory: scheduled maintenance in parts of western New Providence this week — brief interruptions possible between 9 AM and 3 PM.',
			linkUrl: 'https://www.bplco.com',
			isActive: true,
			createdAt: new Date(Date.now() - 2 * 3600_000).toISOString()
		}
	];

	async listActiveNotices(): Promise<Notice[]> {
		return this.notices
			.filter((n) => n.isActive)
			.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
	}

	async listAllNotices(): Promise<Notice[]> {
		return [...this.notices].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
	}

	async createNotice(input: Pick<Notice, 'text' | 'linkUrl'>): Promise<void> {
		this.notices.push({
			id: crypto.randomUUID(),
			text: input.text,
			linkUrl: input.linkUrl,
			isActive: true,
			createdAt: new Date().toISOString()
		});
	}

	async setNoticeActive(id: string, active: boolean): Promise<void> {
		const notice = this.notices.find((n) => n.id === id);
		if (notice) notice.isActive = active;
	}

	// ---- contact messages ------------------------------------------------------

	private contactMessages: ContactMessage[] = [];

	async saveContactMessage(
		input: Pick<ContactMessage, 'name' | 'phone' | 'email' | 'topic' | 'message'>
	): Promise<void> {
		this.contactMessages.push({
			id: crypto.randomUUID(),
			...input,
			createdAt: new Date().toISOString(),
			isRead: false
		});
	}

	async listContactMessages(): Promise<ContactMessage[]> {
		return [...this.contactMessages].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
	}

	async setContactMessageRead(id: string, read: boolean): Promise<void> {
		const msg = this.contactMessages.find((m) => m.id === id);
		if (msg) msg.isRead = read;
	}

	// ---- whatsapp -------------------------------------------------------------

	async getWhatsAppSession(phone: string): Promise<WhatsAppSession | null> {
		return this.waSessions.get(phone) ?? null;
	}

	async saveWhatsAppSession(session: WhatsAppSession): Promise<void> {
		this.waSessions.set(session.phoneNumber, session);
	}

	async clearWhatsAppSession(phone: string): Promise<void> {
		this.waSessions.delete(phone);
	}

	// ---- maintenance ----------------------------------------------------------

	async runMaintenance(): Promise<void> {
		const before = this.statusSnapshot();
		expireStale(this.reports, this.events, new Date());
		this.enqueueAlerts(before);
	}
}
