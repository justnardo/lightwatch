/**
 * SupabaseProvider — production backend.
 *
 * Activates automatically when PUBLIC_SUPABASE_URL and
 * SUPABASE_SERVICE_ROLE_KEY are set. Uses the service-role client
 * (server-side only — this module must never be imported by client code);
 * clustering runs in Postgres via the RPCs defined in
 * supabase/migrations/0003_clustering.sql.
 */

import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { fallbackCoords, familyOf, REPORT_TTL_HOURS, RESTORED_PREFIX, roundCoord } from '$lib/constants';
import { attributionForReport } from '$lib/attribution';
import type {
	AdminAnalytics,
	GrowthMetrics,
	AreaAlert,
	AreaFollower,
	AreaStat,
	ContactMessage,
	EventStatus,
	HistoryStats,
	IssueFamily,
	IssueType,
	NewReportInput,
	Notice,
	OutageEvent,
	PublicReport,
	PushSubscriptionJson,
	Report,
	ReportedArea,
	ReportSource,
	ReportStatus,
	WhatsAppSession
} from '$lib/types';
import type { DataProvider } from './provider';

interface ReportRow {
	id: string;
	session_id: string | null;
	source: string;
	issue_type: string;
	issue_family: string;
	outage_event_id: string | null;
	island: string;
	area: string;
	latitude: number | null;
	longitude: number | null;
	location_source: string | null;
	description: string | null;
	status: string;
	photo_urls: string[] | null;
	created_at: string;
	updated_at: string;
	expires_at: string | null;
	is_flagged: boolean;
	is_hidden: boolean;
	/** Absent until migration 0018 is applied. */
	acq_channel?: string | null;
	acq_detail?: string | null;
}

interface EventRow {
	id: string;
	island: string;
	area: string;
	center_latitude: number | null;
	center_longitude: number | null;
	issue_family: string;
	dominant_issue_type: string | null;
	status: string;
	report_count: number;
	unique_reporter_count: number;
	first_reported_at: string | null;
	last_reported_at: string | null;
	resolved_at: string | null;
	held_until: string | null;
	moderator_note: string | null;
	moderator_note_at: string | null;
}

/** One entry in the area_report_stats() jsonb array (0017). */
interface AreaStatRow {
	island: string;
	area: string;
	totalReports: number;
	activeReports: number;
	resolvedReports: number;
	applianceDamageReports: number;
	lastReportedAt: string | null;
}

/** growth_metrics() returns jsonb; numbers can arrive as strings via numeric. */
function parseGrowthMetrics(raw: unknown): GrowthMetrics {
	const g = raw as Record<string, unknown>;
	const num = (v: unknown) => (v === null || v === undefined ? 0 : Number(v));
	const median = g.medianMinutesToVerify;
	return {
		uniqueReporters: num(g.uniqueReporters),
		newReporters: num(g.newReporters),
		repeatReporters: num(g.repeatReporters),
		verifiedMeasured: num(g.verifiedMeasured),
		medianMinutesToVerify: median === null || median === undefined ? null : Number(median),
		byChannel: Array.isArray(g.byChannel)
			? (g.byChannel as Array<{ channel: string; count: unknown }>).map((c) => ({
					channel: c.channel as GrowthMetrics['byChannel'][number]['channel'],
					count: num(c.count)
				}))
			: []
	};
}

/** PostgREST's "column not in schema cache" (PGRST204) / Postgres 42703. */
function isMissingAcqColumn(error: { code?: string; message?: string }): boolean {
	return (
		(error.code === 'PGRST204' || error.code === '42703') && /acq_/.test(error.message ?? '')
	);
}

function rowToReport(row: ReportRow): Report {
	return {
		id: row.id,
		sessionId: row.session_id ?? '',
		source: row.source as ReportSource,
		issueType: row.issue_type as IssueType,
		issueFamily: row.issue_family as Report['issueFamily'],
		outageEventId: row.outage_event_id,
		island: row.island,
		area: row.area,
		latitude: row.latitude === null ? null : Number(row.latitude),
		longitude: row.longitude === null ? null : Number(row.longitude),
		locationSource: (row.location_source ?? 'device') as Report['locationSource'],
		description: row.description,
		status: (row.status === 'multiple_reports' ? 'reported' : row.status) as ReportStatus,
		photoUrls: row.photo_urls ?? [],
		createdAt: row.created_at,
		updatedAt: row.updated_at,
		expiresAt: row.expires_at ?? row.created_at,
		isFlagged: row.is_flagged,
		isHidden: row.is_hidden,
		acqChannel: (row.acq_channel ?? null) as Report['acqChannel'],
		acqDetail: row.acq_detail ?? null
	};
}

function reportToPublic(r: Report): PublicReport {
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

function rowToEvent(row: EventRow): OutageEvent {
	return {
		id: row.id,
		island: row.island,
		area: row.area,
		// Clustering runs in Postgres and averages the stored ~1 m coordinates, so
		// the centre is rounded here on the way out — a one-report cluster would
		// otherwise republish the exact fix that reportToPublic deliberately blurs.
		centerLatitude: row.center_latitude === null ? null : roundCoord(Number(row.center_latitude)),
		centerLongitude:
			row.center_longitude === null ? null : roundCoord(Number(row.center_longitude)),
		issueFamily: row.issue_family as OutageEvent['issueFamily'],
		dominantIssueType: row.dominant_issue_type as IssueType | null,
		status: row.status as EventStatus,
		reportCount: row.report_count,
		uniqueReporterCount: row.unique_reporter_count,
		firstReportedAt: row.first_reported_at,
		lastReportedAt: row.last_reported_at,
		resolvedAt: row.resolved_at,
		heldUntil: row.held_until ?? null,
		moderatorNote: row.moderator_note ?? null,
		moderatorNoteAt: row.moderator_note_at ?? null
	};
}

export class SupabaseProvider implements DataProvider {
	readonly mode = 'supabase' as const;
	private db: SupabaseClient;

	constructor(url: string, serviceRoleKey: string) {
		this.db = createClient(url, serviceRoleKey, {
			auth: { persistSession: false, autoRefreshToken: false }
		});
	}

	async listPublicReports(): Promise<PublicReport[]> {
		const { data, error } = await this.db
			.from('reports')
			.select('*')
			.eq('is_hidden', false)
			.neq('status', 'expired')
			.order('created_at', { ascending: false })
			.limit(500);
		if (error) throw new Error(`listPublicReports: ${error.message}`);
		return (data as ReportRow[]).map((row) => reportToPublic(rowToReport(row)));
	}

	async listOutageEvents(): Promise<OutageEvent[]> {
		const { data, error } = await this.db
			.from('outage_events')
			.select('*')
			.order('last_reported_at', { ascending: false })
			.limit(200);
		if (error) throw new Error(`listOutageEvents: ${error.message}`);
		return (data as EventRow[]).map(rowToEvent);
	}

	async getAreaStats(): Promise<AreaStat[]> {
		// Grouped in Postgres (supabase/migrations/0017_area_report_stats.sql).
		// This used to read raw `reports` with .limit(2000) and aggregate here,
		// which quietly stopped being true once the archive outgrew the cap:
		// the rows PostgREST returned were an arbitrary subset, so every count
		// built from them was low and the busiest-areas ordering that
		// /dashboard and /outage rank by could name the wrong areas entirely.
		//
		// One jsonb value, not a set of rows — a set-returning RPC is subject
		// to PostgREST's max-rows cap, which would put a fresh silent ceiling
		// where the old one was. Keys already match AreaStat, as history_stats
		// does; counts are cast because bigint is the one field a driver might
		// hand back as a string.
		const { data, error } = await this.db.rpc('area_report_stats');
		if (error) throw new Error(`getAreaStats: ${error.message}`);
		return (data as AreaStatRow[]).map((r) => ({
			island: r.island,
			area: r.area,
			totalReports: Number(r.totalReports),
			activeReports: Number(r.activeReports),
			resolvedReports: Number(r.resolvedReports),
			applianceDamageReports: Number(r.applianceDamageReports),
			lastReportedAt: r.lastReportedAt
		}));
	}

	async listReportedAreas(): Promise<ReportedArea[]> {
		// Grouped in Postgres (supabase/migrations/0016_reported_areas.sql), so
		// the answer is complete however large the archive gets. Deliberately
		// NOT derived from getAreaStats(): that read caps at 2000 raw rows with
		// no ordering, and once the record passes the cap the rows it returns
		// are an arbitrary subset — areas with real history would vanish from
		// the sitemap. Expired reports still count; they leave the live map but
		// never the record, and the page still has something to show.
		// One jsonb value, not a set of rows: a set-returning RPC is subject to
		// PostgREST's max-rows cap, which would silently truncate exactly the
		// list this exists to make complete. See 0016.
		const { data, error } = await this.db.rpc('reported_areas');
		if (error) throw new Error(`reported_areas: ${error.message}`);
		return data as ReportedArea[];
	}

	async getHistoryStats(days: number): Promise<HistoryStats> {
		// Single round trip; the RPC's JSON shape mirrors HistoryStats
		// (supabase/migrations/0009_history_stats.sql).
		const { data, error } = await this.db.rpc('history_stats', { p_days: days });
		if (error) throw new Error(`history_stats: ${error.message}`);
		return data as HistoryStats;
	}

	/**
	 * The report already stored under this idempotency key, plus the cluster it
	 * was linked to. Answers a retry whose original response was lost, so the
	 * reporter still lands on their confirmation screen.
	 */
	private async findByClientReportId(
		clientReportId: string
	): Promise<{ report: PublicReport; event: OutageEvent | null } | null> {
		const { data, error } = await this.db
			.from('reports')
			.select('*')
			.eq('client_report_id', clientReportId)
			.maybeSingle();
		if (error) throw new Error(`findByClientReportId: ${error.message}`);
		if (!data) return null;
		const report = rowToReport(data as ReportRow);

		// The stored row can legitimately have no cluster yet: if the original
		// request's INSERT committed but link_report_to_cluster then failed,
		// createReport threw with the row already written. The client retried and
		// landed here. Returning it unlinked would leave a real report out of
		// every verification count permanently, so finish the job now.
		let eventId = report.outageEventId;
		if (!eventId) {
			const { data: linked, error: rpcError } = await this.db.rpc('link_report_to_cluster', {
				p_report_id: report.id
			});
			if (rpcError) throw new Error(`link_report_to_cluster (replay): ${rpcError.message}`);
			eventId = (linked as string | null) ?? null;
		}

		let event: OutageEvent | null = null;
		if (eventId) {
			const { data: eventRow } = await this.db
				.from('outage_events')
				.select('*')
				.eq('id', eventId)
				.single();
			if (eventRow) event = rowToEvent(eventRow as EventRow);
		}
		return { report: reportToPublic(report), event };
	}

	async createReport(
		input: NewReportInput
	): Promise<{ report: PublicReport; event: OutageEvent | null }> {
		const expiresAt = new Date(Date.now() + REPORT_TTL_HOURS * 3600_000).toISOString();
		// No device GPS? Anchor to the area/island centroid as a display guess;
		// link_report_to_cluster() re-anchors to the cluster centre if this
		// report joins an existing event. Only 'device' rows move a centre.
		let latitude = input.latitude ?? null;
		let longitude = input.longitude ?? null;
		let locationSource: Report['locationSource'] = 'device';
		if (latitude === null || longitude === null) {
			locationSource = 'area';
			const fallback = fallbackCoords(input.island, input.area);
			if (fallback) [latitude, longitude] = fallback;
		}
		const attribution = attributionForReport(input);
		const row: Record<string, unknown> = {
			session_id: input.sessionId,
			source: input.source,
			issue_type: input.issueType,
			issue_family: familyOf(input.issueType),
			island: input.island,
			area: input.area,
			latitude,
			longitude,
			location_source: locationSource,
			description: input.description ?? null,
			photo_urls: input.photoUrls ?? [],
			// Restoration signals are visible on the map (green dot) but are
			// stored resolved so they never count as outage evidence (the
			// clustering functions skip resolved reports — migration 0011).
			status: input.description?.startsWith(RESTORED_PREFIX) ? 'resolved' : 'reported',
			expires_at: expiresAt,
			client_report_id: input.clientReportId ?? null
		};
		if (attribution) {
			row.acq_channel = attribution.channel;
			row.acq_detail = attribution.detail;
		}
		let { data, error } = await this.db.from('reports').insert(row).select('*').single();
		if (error && attribution && isMissingAcqColumn(error)) {
			// Code deployed ahead of migration 0018. Losing the attribution is
			// fine; losing an outage report is not — file it without.
			console.warn('[reports] acq_* columns missing — apply migration 0018');
			delete row.acq_channel;
			delete row.acq_detail;
			({ data, error } = await this.db.from('reports').insert(row).select('*').single());
		}
		if (error) {
			// 23505 on the idempotency key means this exact report attempt is
			// already stored: the first request landed and only its response was
			// lost, so the client retried. Hand back what's there rather than
			// writing a second row that would be counted as another reporter.
			if (error.code === '23505' && input.clientReportId) {
				const existing = await this.findByClientReportId(input.clientReportId);
				if (existing) return existing;
			}
			throw new Error(`createReport: ${error.message}`);
		}
		let report = rowToReport(data as ReportRow);

		// Clustering runs in Postgres — same logic the demo engine mirrors.
		const { data: eventId, error: rpcError } = await this.db.rpc('link_report_to_cluster', {
			p_report_id: report.id
		});
		if (rpcError) throw new Error(`link_report_to_cluster: ${rpcError.message}`);

		// Linking re-anchors a no-GPS report to the centre of the cluster it
		// joined; re-read so the response carries the anchored coordinates.
		if (locationSource !== 'device' && eventId) {
			const { data: fresh } = await this.db
				.from('reports')
				.select('*')
				.eq('id', report.id)
				.single();
			if (fresh) report = rowToReport(fresh as ReportRow);
		}

		let event: OutageEvent | null = null;
		if (eventId) {
			const { data: eventRow } = await this.db
				.from('outage_events')
				.select('*')
				.eq('id', eventId as string)
				.single();
			if (eventRow) event = rowToEvent(eventRow as EventRow);
		}
		return { report: reportToPublic(report), event };
	}

	async countRecentReports(sessionId: string, sinceMs: number): Promise<number> {
		const { count, error } = await this.db
			.from('reports')
			.select('id', { count: 'exact', head: true })
			.eq('session_id', sessionId)
			.gte('created_at', new Date(sinceMs).toISOString());
		if (error) throw new Error(`countRecentReports: ${error.message}`);
		return count ?? 0;
	}

	async recentAreaReportAt(
		sessionId: string,
		island: string,
		area: string,
		issueFamily: IssueFamily,
		sinceIso: string
	): Promise<string | null> {
		// Escape ilike wildcards so a % or _ typed into an area name can't
		// broaden the match.
		const areaPattern = area.replace(/([%_\\])/g, '\\$1');
		const { data, error } = await this.db
			.from('reports')
			.select('created_at')
			.eq('session_id', sessionId)
			.eq('island', island)
			.eq('issue_family', issueFamily)
			.ilike('area', areaPattern)
			.gte('created_at', sinceIso)
			// A hidden report contributes nothing to the public map or the cluster
			// count, so it can't stand in for this person's voice: absorbing on its
			// behalf would both block a legitimate refile and tell the reporter
			// they're "already counted" when they aren't.
			.eq('is_hidden', false)
			.order('created_at', { ascending: false })
			.limit(1);
		if (error) throw new Error(`recentAreaReportAt: ${error.message}`);
		const rows = data as Array<{ created_at: string }>;
		return rows.length > 0 ? rows[0].created_at : null;
	}

	async listAdminReports(range?: { fromIso?: string; toIso?: string }): Promise<Report[]> {
		let query = this.db
			.from('reports')
			.select('*')
			.order('is_flagged', { ascending: false })
			.order('created_at', { ascending: false })
			.limit(500);
		if (range?.fromIso) query = query.gte('created_at', range.fromIso);
		if (range?.toIso) query = query.lt('created_at', range.toIso);
		const { data, error } = await query;
		if (error) throw new Error(`listAdminReports: ${error.message}`);
		return (data as ReportRow[]).map(rowToReport);
	}

	async listReportsSince(sinceIso: string): Promise<Report[]> {
		// Paged so exports are not capped by the moderation queue's 500-row
		// limit (or PostgREST's per-request max-rows).
		const PAGE = 1000;
		const MAX_ROWS = 20_000;
		const rows: ReportRow[] = [];
		for (let from = 0; from < MAX_ROWS; from += PAGE) {
			const { data, error } = await this.db
				.from('reports')
				.select('*')
				.gte('created_at', sinceIso)
				.order('created_at', { ascending: false })
				.range(from, from + PAGE - 1);
			if (error) throw new Error(`listReportsSince: ${error.message}`);
			rows.push(...(data as ReportRow[]));
			if ((data as ReportRow[]).length < PAGE) break;
		}
		return rows.map(rowToReport);
	}

	async getAdminAnalytics(days: number): Promise<AdminAnalytics> {
		// Calendar-aligned UTC window, same as history_stats, so the KPI
		// tiles and by-channel counts shown together sum to the same total.
		const todayStart = new Date().setUTCHours(0, 0, 0, 0);
		const since = new Date(todayStart - (days - 1) * 86_400_000).toISOString();

		const { data: reportRows, error } = await this.db
			.from('reports')
			.select('source, is_flagged, is_hidden')
			.gte('created_at', since)
			.limit(5000);
		if (error) throw new Error(`getAdminAnalytics reports: ${error.message}`);

		const sourceCounts = new Map<string, number>();
		let flagged = 0;
		let hidden = 0;
		for (const r of reportRows as Array<{ source: string; is_flagged: boolean; is_hidden: boolean }>) {
			sourceCounts.set(r.source, (sourceCounts.get(r.source) ?? 0) + 1);
			if (r.is_flagged) flagged += 1;
			if (r.is_hidden) hidden += 1;
		}

		const [followers, newFollowers, sent, pending] = await Promise.all([
			this.db.from('area_followers').select('id', { count: 'exact', head: true }),
			this.db
				.from('area_followers')
				.select('id', { count: 'exact', head: true })
				.gte('created_at', since),
			this.db
				.from('area_alerts')
				.select('id', { count: 'exact', head: true })
				.not('sent_at', 'is', null)
				.gte('created_at', since),
			this.db.from('area_alerts').select('id', { count: 'exact', head: true }).is('sent_at', null)
		]);
		if (followers.error) throw new Error(`getAdminAnalytics followers: ${followers.error.message}`);
		if (newFollowers.error)
			throw new Error(`getAdminAnalytics new followers: ${newFollowers.error.message}`);
		if (sent.error) throw new Error(`getAdminAnalytics alerts sent: ${sent.error.message}`);
		if (pending.error) throw new Error(`getAdminAnalytics alerts pending: ${pending.error.message}`);

		// Growth metrics are additive: if they can't be read (migration 0018
		// not applied yet), the rest of the analytics tab still renders.
		let growth: GrowthMetrics | null = null;
		const { data: growthData, error: growthError } = await this.db.rpc('growth_metrics', {
			p_days: days
		});
		if (growthError) {
			console.error(`[analytics] growth_metrics: ${growthError.message}`);
		} else if (growthData) {
			growth = parseGrowthMetrics(growthData);
		}

		return {
			growth,
			periodDays: days,
			bySource: [...sourceCounts.entries()]
				.map(([source, count]) => ({ source: source as AdminAnalytics['bySource'][number]['source'], count }))
				.sort((a, b) => b.count - a.count),
			flagged,
			hidden,
			followers: followers.count ?? 0,
			newFollowers: newFollowers.count ?? 0,
			alertsSent: sent.count ?? 0,
			alertsPending: pending.count ?? 0
		};
	}

	private async recomputeEventOf(reportId: string): Promise<void> {
		const { data } = await this.db
			.from('reports')
			.select('outage_event_id')
			.eq('id', reportId)
			.single();
		const eventId = (data as { outage_event_id: string | null } | null)?.outage_event_id;
		if (eventId) {
			await this.db.rpc('recompute_outage_event', { p_event_id: eventId });
		}
	}

	async setReportStatus(id: string, status: ReportStatus): Promise<void> {
		const { error } = await this.db.from('reports').update({ status }).eq('id', id);
		if (error) throw new Error(`setReportStatus: ${error.message}`);
		await this.recomputeEventOf(id);
	}

	async setReportHidden(id: string, hidden: boolean): Promise<void> {
		const { error } = await this.db.from('reports').update({ is_hidden: hidden }).eq('id', id);
		if (error) throw new Error(`setReportHidden: ${error.message}`);
		await this.recomputeEventOf(id);
	}

	async setReportFlagged(id: string, flagged: boolean): Promise<void> {
		const { error } = await this.db.from('reports').update({ is_flagged: flagged }).eq('id', id);
		if (error) throw new Error(`setReportFlagged: ${error.message}`);
	}

	async setEventStatus(id: string, status: EventStatus): Promise<void> {
		const patch: Record<string, unknown> = { status };
		if (status === 'resolved') patch.resolved_at = new Date().toISOString();
		// The outage is over — clear any "confirmed ongoing" hold.
		if (status === 'resolved' || status === 'expired') patch.held_until = null;
		const { error } = await this.db.from('outage_events').update(patch).eq('id', id);
		if (error) throw new Error(`setEventStatus: ${error.message}`);
		if (status === 'resolved') {
			await this.db
				.from('reports')
				.update({ status: 'resolved' })
				.eq('outage_event_id', id)
				.in('status', ['reported', 'multiple_reports']);
		}
	}

	private noticeRowToNotice(row: {
		id: string;
		text: string;
		link_url: string | null;
		is_active: boolean;
		created_at: string;
	}): Notice {
		return {
			id: row.id,
			text: row.text,
			linkUrl: row.link_url,
			isActive: row.is_active,
			createdAt: row.created_at
		};
	}

	async listActiveNotices(): Promise<Notice[]> {
		const { data, error } = await this.db
			.from('notices')
			.select('*')
			.eq('is_active', true)
			.order('created_at', { ascending: false })
			.limit(10);
		if (error) throw new Error(`listActiveNotices: ${error.message}`);
		return (data as Parameters<typeof this.noticeRowToNotice>[0][]).map((r) =>
			this.noticeRowToNotice(r)
		);
	}

	async listAllNotices(): Promise<Notice[]> {
		const { data, error } = await this.db
			.from('notices')
			.select('*')
			.order('created_at', { ascending: false })
			.limit(100);
		if (error) throw new Error(`listAllNotices: ${error.message}`);
		return (data as Parameters<typeof this.noticeRowToNotice>[0][]).map((r) =>
			this.noticeRowToNotice(r)
		);
	}

	async createNotice(input: Pick<Notice, 'text' | 'linkUrl'>): Promise<void> {
		const { error } = await this.db
			.from('notices')
			.insert({ text: input.text, link_url: input.linkUrl });
		if (error) throw new Error(`createNotice: ${error.message}`);
	}

	async setNoticeActive(id: string, active: boolean): Promise<void> {
		const { error } = await this.db.from('notices').update({ is_active: active }).eq('id', id);
		if (error) throw new Error(`setNoticeActive: ${error.message}`);
	}

	async saveContactMessage(
		input: Pick<ContactMessage, 'name' | 'phone' | 'email' | 'topic' | 'message'>
	): Promise<void> {
		const { error } = await this.db.from('contact_messages').insert({
			name: input.name,
			phone: input.phone,
			email: input.email,
			topic: input.topic,
			message: input.message
		});
		if (error) throw new Error(`saveContactMessage: ${error.message}`);
	}

	async listContactMessages(): Promise<ContactMessage[]> {
		const { data, error } = await this.db
			.from('contact_messages')
			.select('*')
			.order('created_at', { ascending: false })
			.limit(200);
		if (error) throw new Error(`listContactMessages: ${error.message}`);
		return (
			data as Array<{
				id: string;
				name: string;
				phone: string | null;
				email: string | null;
				topic: string;
				message: string;
				created_at: string;
				is_read: boolean;
			}>
		).map((row) => ({
			id: row.id,
			name: row.name,
			phone: row.phone ?? '',
			email: row.email ?? '',
			topic: row.topic,
			message: row.message,
			createdAt: row.created_at,
			isRead: row.is_read
		}));
	}

	async setContactMessageRead(id: string, read: boolean): Promise<void> {
		const { error } = await this.db
			.from('contact_messages')
			.update({ is_read: read })
			.eq('id', id);
		if (error) throw new Error(`setContactMessageRead: ${error.message}`);
	}

	async getWhatsAppSession(phone: string): Promise<WhatsAppSession | null> {
		const { data, error } = await this.db
			.from('whatsapp_sessions')
			.select('*')
			.eq('phone_number', phone)
			.maybeSingle();
		if (error) throw new Error(`getWhatsAppSession: ${error.message}`);
		if (!data) return null;
		return {
			phoneNumber: data.phone_number,
			currentStep: data.current_step ?? 'idle',
			draftReport: (data.draft_report as Record<string, unknown>) ?? {},
			lastMessageAt: data.last_message_at ?? data.created_at
		};
	}

	async saveWhatsAppSession(session: WhatsAppSession): Promise<void> {
		const { error } = await this.db.from('whatsapp_sessions').upsert(
			{
				phone_number: session.phoneNumber,
				current_step: session.currentStep,
				draft_report: session.draftReport,
				last_message_at: session.lastMessageAt
			},
			{ onConflict: 'phone_number' }
		);
		if (error) throw new Error(`saveWhatsAppSession: ${error.message}`);
	}

	async clearWhatsAppSession(phone: string): Promise<void> {
		const { error } = await this.db
			.from('whatsapp_sessions')
			.delete()
			.eq('phone_number', phone);
		if (error) throw new Error(`clearWhatsAppSession: ${error.message}`);
	}

	async runMaintenance(): Promise<void> {
		const { error } = await this.db.rpc('expire_stale_reports');
		if (error) throw new Error(`expire_stale_reports: ${error.message}`);
	}

	// ---- area alerts (enqueued by the DB trigger in 0006_area_alerts.sql) ----

	async followArea(phone: string, island: string, area: string): Promise<void> {
		const { error } = await this.db
			.from('area_followers')
			.upsert(
				{ phone, island, area },
				{ onConflict: 'phone,island,area', ignoreDuplicates: true }
			);
		if (error) throw new Error(`followArea: ${error.message}`);
	}

	async unfollowAll(phone: string): Promise<void> {
		const { error } = await this.db.from('area_followers').delete().eq('phone', phone);
		if (error) throw new Error(`unfollowAll: ${error.message}`);
	}

	async unfollowAreaByPhone(phone: string, island: string, area: string): Promise<void> {
		const { error } = await this.db
			.from('area_followers')
			.delete()
			.eq('phone', phone)
			.eq('island', island)
			.eq('area', area);
		if (error) throw new Error(`unfollowAreaByPhone: ${error.message}`);
	}

	async savePushSubscription(id: string, subscription: PushSubscriptionJson): Promise<void> {
		const { error } = await this.db
			.from('push_subscriptions')
			.upsert({ id, subscription }, { onConflict: 'id' });
		if (error) throw new Error(`savePushSubscription: ${error.message}`);
	}

	async getPushSubscription(id: string): Promise<PushSubscriptionJson | null> {
		const { data, error } = await this.db
			.from('push_subscriptions')
			.select('subscription')
			.eq('id', id)
			.maybeSingle();
		if (error) throw new Error(`getPushSubscription: ${error.message}`);
		return (data?.subscription as PushSubscriptionJson) ?? null;
	}

	async deletePushSubscription(id: string): Promise<void> {
		const { error } = await this.db.from('push_subscriptions').delete().eq('id', id);
		if (error) throw new Error(`deletePushSubscription: ${error.message}`);
	}

	async isFollowing(phone: string, island: string, area: string): Promise<boolean> {
		const { count, error } = await this.db
			.from('area_followers')
			.select('id', { count: 'exact', head: true })
			.eq('phone', phone)
			.eq('island', island)
			.eq('area', area);
		if (error) throw new Error(`isFollowing: ${error.message}`);
		return (count ?? 0) > 0;
	}

	async takePendingAlerts(limit: number): Promise<AreaAlert[]> {
		// Claim-then-return: only rows this update actually flipped are handed
		// out, so two concurrent drains never send the same alert twice.
		const { data: rows, error } = await this.db
			.from('area_alerts')
			.select('id')
			.is('sent_at', null)
			.order('created_at', { ascending: true })
			.limit(limit);
		if (error) throw new Error(`takePendingAlerts: ${error.message}`);
		const ids = (rows as Array<{ id: string }>).map((r) => r.id);
		if (ids.length === 0) return [];

		const { data: claimed, error: claimError } = await this.db
			.from('area_alerts')
			.update({ sent_at: new Date().toISOString() })
			.in('id', ids)
			.is('sent_at', null)
			.select('*');
		if (claimError) throw new Error(`takePendingAlerts claim: ${claimError.message}`);
		return (claimed as AlertRow[]).map(rowToAlert);
	}

	async requeueAlert(id: string): Promise<void> {
		// Bounded: after 3 total attempts the alert stays consumed.
		const { error } = await this.db.rpc('requeue_area_alert', { p_alert_id: id });
		if (error) throw new Error(`requeueAlert: ${error.message}`);
	}

	async listFollowers(): Promise<AreaFollower[]> {
		const { data, error } = await this.db
			.from('area_followers')
			.select('*')
			.order('created_at', { ascending: false })
			.limit(1000);
		if (error) throw new Error(`listFollowers: ${error.message}`);
		return (
			data as Array<{
				id: string;
				phone: string;
				island: string;
				area: string;
				created_at: string;
			}>
		).map((row) => ({
			id: row.id,
			phone: row.phone,
			island: row.island,
			area: row.area,
			createdAt: row.created_at
		}));
	}

	async unfollowArea(followerId: string): Promise<void> {
		const { error } = await this.db.from('area_followers').delete().eq('id', followerId);
		if (error) throw new Error(`unfollowArea: ${error.message}`);
	}

	async listRecentAlerts(limit: number): Promise<AreaAlert[]> {
		const { data, error } = await this.db
			.from('area_alerts')
			.select('*')
			.order('created_at', { ascending: false })
			.limit(limit);
		if (error) throw new Error(`listRecentAlerts: ${error.message}`);
		return (data as AlertRow[]).map(rowToAlert);
	}

	async holdEvent(id: string, hours: number): Promise<void> {
		const heldUntil = new Date(Date.now() + hours * 3600_000).toISOString();
		const { data, error: readErr } = await this.db
			.from('outage_events')
			.select('status')
			.eq('id', id)
			.single();
		if (readErr) throw new Error(`holdEvent: ${readErr.message}`);
		const patch: Record<string, unknown> = { held_until: heldUntil };
		// A hold asserts the outage is ongoing, so revive a terminal cluster —
		// the map hides expired events, so a hold alone wouldn't show it.
		const status = (data as { status: string } | null)?.status;
		if (status === 'expired' || status === 'resolved') {
			patch.status = 'monitoring';
			patch.resolved_at = null;
		}
		const { error } = await this.db.from('outage_events').update(patch).eq('id', id);
		if (error) throw new Error(`holdEvent: ${error.message}`);
	}

	async releaseHold(id: string): Promise<void> {
		const { error } = await this.db
			.from('outage_events')
			.update({ held_until: null })
			.eq('id', id);
		if (error) throw new Error(`releaseHold: ${error.message}`);
	}

	async setModeratorNote(id: string, note: string, notify: boolean): Promise<void> {
		const trimmed = note.trim();
		const value = trimmed.length > 0 ? trimmed : null;
		const { data, error } = await this.db
			.from('outage_events')
			.update({
				moderator_note: value,
				moderator_note_at: value ? new Date().toISOString() : null
			})
			.eq('id', id)
			.select('island, area, dominant_issue_type')
			.single();
		if (error) throw new Error(`setModeratorNote: ${error.message}`);
		if (!notify || !value) return;

		const evt = data as { island: string; area: string; dominant_issue_type: string | null };
		const { data: followers, error: fErr } = await this.db
			.from('area_followers')
			.select('phone')
			.eq('island', evt.island)
			.eq('area', evt.area);
		if (fErr) throw new Error(`setModeratorNote followers: ${fErr.message}`);
		const rows = (followers as Array<{ phone: string }>).map((f) => ({
			event_id: id,
			phone: f.phone,
			island: evt.island,
			area: evt.area,
			kind: 'moderator_update',
			issue_type: evt.dominant_issue_type,
			note: value
		}));
		if (rows.length === 0) return;
		const { error: insErr } = await this.db.from('area_alerts').insert(rows);
		if (insErr) throw new Error(`setModeratorNote enqueue: ${insErr.message}`);
	}
}

interface AlertRow {
	id: string;
	event_id: string;
	phone: string;
	island: string;
	area: string;
	kind: string;
	issue_type: string | null;
	note: string | null;
	created_at: string;
	sent_at: string | null;
}

function rowToAlert(row: AlertRow): AreaAlert {
	return {
		id: row.id,
		eventId: row.event_id,
		phone: row.phone,
		island: row.island,
		area: row.area,
		kind: row.kind as AreaAlert['kind'],
		issueType: row.issue_type as IssueType | null,
		note: row.note ?? null,
		createdAt: row.created_at,
		sentAt: row.sent_at
	};
}
