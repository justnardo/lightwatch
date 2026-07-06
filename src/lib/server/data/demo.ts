/**
 * DemoProvider — fully functional in-memory backend.
 *
 * Runs when no Supabase credentials are configured. Seeded with realistic
 * New Providence activity and driven by the same clustering rules as the
 * production SQL (via src/lib/server/clustering.ts). State lives for the
 * lifetime of the server process.
 */

import { fallbackCoords, familyOf, REPORT_TTL_HOURS, roundCoord } from '$lib/constants';
import type {
	AreaStat,
	ContactMessage,
	EventStatus,
	NewReportInput,
	Notice,
	OutageEvent,
	PublicReport,
	Report,
	ReportStatus,
	WhatsAppSession
} from '$lib/types';
import { assignToEvent, corroborateDamage, expireStale, recomputeEvent } from '../clustering';
import type { DataProvider } from './provider';
import { buildSeedReports } from './seed';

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
	private waSessions = new Map<string, WhatsAppSession>();
	private eventSeq = 0;

	constructor() {
		// Feed the seed through the real pipeline (oldest first) so clusters,
		// verification, and corroboration all come from production logic.
		const seeds = buildSeedReports(new Date()).sort((a, b) =>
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
		if (!event) {
			this.eventSeq += 1;
			event = {
				id: `event-${this.eventSeq}`,
				island: report.island,
				area: report.area,
				centerLatitude: report.latitude,
				centerLongitude: report.longitude,
				issueFamily: report.issueFamily as 'power_loss' | 'streetlight',
				dominantIssueType: report.issueType,
				status: 'monitoring',
				reportCount: 0,
				uniqueReporterCount: 0,
				firstReportedAt: report.createdAt,
				lastReportedAt: report.createdAt,
				resolvedAt: null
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

	// ---- writes --------------------------------------------------------------

	async createReport(
		input: NewReportInput
	): Promise<{ report: PublicReport; event: OutageEvent | null }> {
		const now = new Date();
		// No device GPS? Anchor the report to its area/island so Family Island
		// reports still show up on the map.
		let latitude = input.latitude ?? null;
		let longitude = input.longitude ?? null;
		if (latitude === null || longitude === null) {
			const fallback = fallbackCoords(input.island, input.area);
			if (fallback) [latitude, longitude] = fallback;
		}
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
			description: input.description ?? null,
			status: 'reported',
			photoUrls: input.photoUrls ?? [],
			createdAt: now.toISOString(),
			updatedAt: now.toISOString(),
			expiresAt: new Date(now.getTime() + REPORT_TTL_HOURS * 3600_000).toISOString(),
			isFlagged: false,
			isHidden: false
		};
		const event = this.ingest(report, now);
		return { report: toPublic(report), event };
	}

	async countRecentReports(sessionId: string, sinceMs: number): Promise<number> {
		return this.reports.filter(
			(r) => r.sessionId === sessionId && new Date(r.createdAt).getTime() >= sinceMs
		).length;
	}

	// ---- admin ---------------------------------------------------------------

	async listAdminReports(): Promise<Report[]> {
		return [...this.reports].sort((a, b) => {
			if (a.isFlagged !== b.isFlagged) return a.isFlagged ? -1 : 1;
			return b.createdAt.localeCompare(a.createdAt);
		});
	}

	private touchEventOf(report: Report): void {
		if (!report.outageEventId) return;
		const event = this.events.find((e) => e.id === report.outageEventId);
		if (event) this.replaceEvent(recomputeEvent(event, this.membersOf(event.id)));
	}

	async setReportStatus(id: string, status: ReportStatus): Promise<void> {
		const report = this.reports.find((r) => r.id === id);
		if (!report) return;
		report.status = status;
		report.updatedAt = new Date().toISOString();
		this.touchEventOf(report);
	}

	async setReportHidden(id: string, hidden: boolean): Promise<void> {
		const report = this.reports.find((r) => r.id === id);
		if (!report) return;
		report.isHidden = hidden;
		report.updatedAt = new Date().toISOString();
		this.touchEventOf(report);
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
		event.status = status;
		if (status === 'resolved') {
			event.resolvedAt = new Date().toISOString();
			for (const member of this.membersOf(id)) {
				if (member.status === 'reported') member.status = 'resolved';
			}
		}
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
		expireStale(this.reports, this.events, new Date());
	}
}
