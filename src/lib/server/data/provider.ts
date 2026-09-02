/**
 * DataProvider — the single seam between the app and its storage.
 *
 * Every page load, API route, and the WhatsApp state machine talk to this
 * interface only. Two implementations exist:
 *   - DemoProvider    (default): in-memory, seeded, TS clustering engine
 *   - SupabaseProvider: activates when PUBLIC_SUPABASE_URL and
 *     SUPABASE_SERVICE_ROLE_KEY are present in the environment
 */

import { env } from '$env/dynamic/private';
import { env as publicEnv } from '$env/dynamic/public';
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
	PushSubscriptionJson,
	PublicReport,
	Report,
	ReportedArea,
	ReportStatus,
	WhatsAppSession
} from '$lib/types';

export interface DataProvider {
	readonly mode: 'demo' | 'supabase';

	/** Non-hidden, non-expired reports with coordinates rounded to ~110 m. */
	listPublicReports(): Promise<PublicReport[]>;
	listOutageEvents(): Promise<OutageEvent[]>;
	getAreaStats(): Promise<AreaStat[]>;
	/**
	 * Every island/area that has any non-hidden report behind it, over the
	 * complete record. Distinct from getAreaStats(), whose counts come from a
	 * capped read of raw reports: this one must be exhaustive, because the
	 * sitemap uses it to decide which area pages to withhold from Google and a
	 * missing row there silently un-lists a page that has history.
	 */
	listReportedAreas(): Promise<ReportedArea[]>;
	/** Aggregated history over the last N days (expired reports included —
	 * they leave the live map but never the record). */
	getHistoryStats(days: number): Promise<HistoryStats>;

	/** Validated insert; runs cluster assignment and returns the joined event. */
	createReport(input: NewReportInput): Promise<{ report: PublicReport; event: OutageEvent | null }>;
	/** Reports created by this session since the given timestamp (rate limiting). */
	countRecentReports(sessionId: string, sinceMs: number): Promise<number>;
	/** When this session last reported this island/area (case-insensitive) in the
	 * same issue family since the given time, or null if it hasn't — used to
	 * absorb duplicate one-tap confirms without swallowing reports about a
	 * different problem. Hidden reports are ignored: they are off the map and
	 * out of the cluster count, so absorbing on their behalf would block a
	 * legitimate refile. Returns the timestamp rather than a boolean so the
	 * reporter can be told *when* they already reported: "you filed this at
	 * 8:13pm" answers "did my report go through?" in a way "already counted"
	 * does not. */
	recentAreaReportAt(
		sessionId: string,
		island: string,
		area: string,
		issueFamily: IssueFamily,
		sinceIso: string
	): Promise<string | null>;

	/** Admin surfaces — exact coordinates, hidden/flagged included. An
	 * optional created_at window (fromIso inclusive, toIso exclusive) is
	 * applied server-side so date filters aren't blinded by the row cap. */
	listAdminReports(range?: { fromIso?: string; toIso?: string }): Promise<Report[]>;
	/** Every report created at/after `sinceIso` (for exports; not page-capped). */
	listReportsSince(sinceIso: string): Promise<Report[]>;
	/** Admin-only operational analytics over the last N days. */
	getAdminAnalytics(days: number): Promise<AdminAnalytics>;
	setReportStatus(id: string, status: ReportStatus): Promise<void>;
	setReportHidden(id: string, hidden: boolean): Promise<void>;
	setReportFlagged(id: string, flagged: boolean): Promise<void>;
	setEventStatus(id: string, status: EventStatus): Promise<void>;

	/** Public notices (admin-curated, e.g. relayed BPL announcements). */
	listActiveNotices(): Promise<Notice[]>;
	listAllNotices(): Promise<Notice[]>;
	createNotice(input: Pick<Notice, 'text' | 'linkUrl'>): Promise<void>;
	setNoticeActive(id: string, active: boolean): Promise<void>;

	/** Contact-us messages (reviewed in the admin panel). */
	saveContactMessage(
		input: Pick<ContactMessage, 'name' | 'phone' | 'email' | 'topic' | 'message'>
	): Promise<void>;
	listContactMessages(): Promise<ContactMessage[]>;
	setContactMessageRead(id: string, read: boolean): Promise<void>;

	/** WhatsApp conversation state. */
	getWhatsAppSession(phone: string): Promise<WhatsAppSession | null>;
	saveWhatsAppSession(session: WhatsAppSession): Promise<void>;
	clearWhatsAppSession(phone: string): Promise<void>;

	/** Area alerts — "follow my area" over WhatsApp or web push. */
	followArea(phone: string, island: string, area: string): Promise<void>;
	unfollowAll(phone: string): Promise<void>;
	unfollowAreaByPhone(phone: string, island: string, area: string): Promise<void>;
	isFollowing(phone: string, island: string, area: string): Promise<boolean>;

	/** Web-push subscriptions, keyed by an endpoint hash (see $lib/server/push). */
	savePushSubscription(id: string, subscription: PushSubscriptionJson): Promise<void>;
	getPushSubscription(id: string): Promise<PushSubscriptionJson | null>;
	deletePushSubscription(id: string): Promise<void>;
	/** Dequeue up to `limit` unsent alerts, marking them sent. */
	takePendingAlerts(limit: number): Promise<AreaAlert[]>;
	/** Put a failed alert back in the outbox for a later drain (bounded retries). */
	requeueAlert(id: string): Promise<void>;

	/** Admin surfaces for the alert system. */
	listFollowers(): Promise<AreaFollower[]>;
	unfollowArea(followerId: string): Promise<void>;
	/** Newest first, sent and pending alike (sentAt tells them apart). */
	listRecentAlerts(limit: number): Promise<AreaAlert[]>;

	/** Moderator cluster tools. */
	holdEvent(id: string, hours: number): Promise<void>;
	releaseHold(id: string): Promise<void>;
	/** Set (or clear, with empty string) the public moderator note. When
	 * notify is true, queues a moderator_update alert to the area's followers. */
	setModeratorNote(id: string, note: string, notify: boolean): Promise<void>;

	/** Expiry pass — run on a schedule and after writes. */
	runMaintenance(): Promise<void>;
}

let provider: DataProvider | null = null;

export async function getProvider(): Promise<DataProvider> {
	if (provider) return provider;
	const url = publicEnv.PUBLIC_SUPABASE_URL;
	const serviceKey = env.SUPABASE_SERVICE_ROLE_KEY;
	if (url && serviceKey) {
		// Dynamic import keeps supabase-js out of the demo path entirely.
		const { SupabaseProvider } = await import('./supabase');
		provider = new SupabaseProvider(url, serviceKey);
	} else {
		const { DemoProvider } = await import('./demo');
		provider = new DemoProvider();
	}
	return provider!;
}
