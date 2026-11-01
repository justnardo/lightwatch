/**
 * Core domain types for LightWatch242.
 *
 * Mirrors the Supabase schema in supabase/migrations/0001_init_schema.sql.
 * `Report` is the full server-side record (exact coordinates, session id).
 * `PublicReport` is the only report shape that ever reaches a client:
 * coordinates rounded to ~110 m, no session/PII fields.
 */

import type { AcqChannel, Attribution } from '$lib/attribution';

export type IssueType =
	| 'power_outage'
	| 'flickering_power'
	| 'low_voltage'
	| 'broken_streetlight'
	| 'grid_issue'
	| 'appliance_damage';

export type IssueFamily = 'power_loss' | 'streetlight' | 'appliance_damage';

export type ReportStatus = 'reported' | 'possibly_restored' | 'resolved' | 'expired';

export type EventStatus = 'active' | 'monitoring' | 'possibly_restored' | 'resolved' | 'expired';

export type ReportSource = 'web' | 'whatsapp' | 'admin' | 'api';

export interface Report {
	id: string;
	sessionId: string;
	source: ReportSource;
	issueType: IssueType;
	issueFamily: IssueFamily;
	outageEventId: string | null;
	island: string;
	area: string;
	latitude: number | null;
	longitude: number | null;
	/**
	 * How the coordinates were obtained. 'device': the reporter's client sent
	 * them (GPS or a geocoded address) — real evidence of where the problem
	 * is. 'area': no usable fix, so the server anchored the report to its
	 * area/island centroid — a display guess, never position evidence.
	 * 'anchor': no usable fix, but the report joined an existing cluster and
	 * was anchored to that cluster's centre. Only 'device' rows may move a
	 * cluster's centre.
	 */
	locationSource: 'device' | 'area' | 'anchor';
	description: string | null;
	status: ReportStatus;
	photoUrls: string[];
	createdAt: string;
	updatedAt: string;
	expiresAt: string;
	isFlagged: boolean;
	isHidden: boolean;
	/** How the reporter found LightWatch (src/lib/attribution.ts). Absent on
	 * reports filed before attribution existed. */
	acqChannel?: AcqChannel | null;
	acqDetail?: string | null;
}

export interface PublicReport {
	id: string;
	issueType: IssueType;
	issueFamily: IssueFamily;
	outageEventId: string | null;
	island: string;
	area: string;
	latitude: number | null;
	longitude: number | null;
	description: string | null;
	status: ReportStatus;
	createdAt: string;
}

export interface OutageEvent {
	id: string;
	island: string;
	area: string;
	centerLatitude: number | null;
	centerLongitude: number | null;
	issueFamily: Exclude<IssueFamily, 'appliance_damage'>;
	dominantIssueType: IssueType | null;
	status: EventStatus;
	reportCount: number;
	uniqueReporterCount: number;
	firstReportedAt: string | null;
	lastReportedAt: string | null;
	resolvedAt: string | null;
	/**
	 * Moderator "confirmed ongoing" hold. While held_until is in the future,
	 * auto-expiry/demotion is suspended and the cluster shows a distinct marker.
	 * Time-boxed on purpose so a forgotten hold can't strand a cluster forever.
	 */
	heldUntil: string | null;
	/** Latest moderator note shown on the cluster (public). */
	moderatorNote: string | null;
	moderatorNoteAt: string | null;
}

export interface AreaStat {
	island: string;
	area: string;
	totalReports: number;
	activeReports: number;
	resolvedReports: number;
	applianceDamageReports: number;
	lastReportedAt: string | null;
}

/**
 * An island/area pair that has report history — an existence fact, not a
 * count. Deliberately separate from AreaStat: the counts there come from a
 * capped read of raw reports, while this is derived from the complete record
 * (see reported_areas() in 0016). The sitemap needs the complete answer.
 */
export interface ReportedArea {
	island: string;
	area: string;
}

export interface WhatsAppSession {
	phoneNumber: string;
	currentStep: string;
	draftReport: Record<string, unknown>;
	lastMessageAt: string;
}

export interface ContactMessage {
	id: string;
	name: string;
	phone: string;
	email: string;
	topic: string;
	message: string;
	createdAt: string;
	isRead: boolean;
}

/** Admin-curated public notice (e.g. relaying an official BPL announcement). */
export interface Notice {
	id: string;
	text: string;
	linkUrl: string | null;
	isActive: boolean;
	createdAt: string;
}

/**
 * Serialized browser push subscription (PushSubscription.toJSON()).
 * Stored keyed by a hash of the endpoint; the matching area follower row
 * uses the synthetic phone `push:<id>` so push devices ride the same
 * alert outbox as WhatsApp followers.
 */
export interface PushSubscriptionJson {
	endpoint: string;
	expirationTime?: number | null;
	keys: { p256dh: string; auth: string };
}

/** A WhatsApp number (or `push:<id>` device) following an area for outage alerts. */
export interface AreaFollower {
	id: string;
	phone: string;
	island: string;
	area: string;
	createdAt: string;
}

export type AlertKind = 'verified' | 'possibly_restored' | 'resolved' | 'moderator_update';

/** One outbound alert (status transition, or a moderator update, × follower). */
export interface AreaAlert {
	id: string;
	eventId: string;
	phone: string;
	island: string;
	area: string;
	kind: AlertKind;
	issueType: IssueType | null;
	/** Only set for kind 'moderator_update' — the note text to relay. */
	note: string | null;
	createdAt: string;
	/** null while waiting in the outbox; set when handed to the sender. */
	sentAt: string | null;
	/** Delivery attempts so far — requeue-on-failure gives up after a few. */
	attempts?: number;
}

/** Aggregated outage history for the public /history page. */
export interface HistoryStats {
	periodDays: number;
	totalReports: number;
	verifiedEvents: number;
	areasAffected: number;
	/** Median first-report → close for verified outages; null when none closed. */
	medianOutageHours: number | null;
	/** One entry per day, oldest first; counts by issue family. */
	daily: Array<{
		date: string; // YYYY-MM-DD
		powerLoss: number;
		streetlight: number;
		applianceDamage: number;
	}>;
	/** Most-reported areas in the period, descending. */
	topAreas: Array<{
		island: string;
		area: string;
		reports: number;
		verifiedEvents: number;
		lastReportAt: string | null;
	}>;
}

/** Admin-only operational analytics over the last N days. */
export interface AdminAnalytics {
	periodDays: number;
	/** Report counts by submission channel, descending. */
	bySource: Array<{ source: ReportSource; count: number }>;
	flagged: number;
	hidden: number;
	/** Current follower total (not windowed). */
	followers: number;
	/** Followers who signed up inside the period (growth signal). */
	newFollowers: number;
	/** Alerts delivered in the period / waiting right now. */
	alertsSent: number;
	alertsPending: number;
	/** Reporter growth and verification speed. null when it couldn't be read
	 * (e.g. migration 0018 not yet applied) — the rest still renders. */
	growth: GrowthMetrics | null;
}

/** Mirrors growth_metrics() in supabase/migrations/0018_growth_metrics.sql. */
export interface GrowthMetrics {
	uniqueReporters: number;
	/** Reporters whose first-ever report falls in the period. */
	newReporters: number;
	/** Period reporters who have reported 2+ separate outages, all time. */
	repeatReporters: number;
	/** Verified events in the period with a measurable time to verify. */
	verifiedMeasured: number;
	/** First report → 3rd distinct reporter. null when nothing was verified. */
	medianMinutesToVerify: number | null;
	/** Reports per acquisition channel; 'unknown' = no attribution recorded. */
	byChannel: Array<{ channel: AcqChannel | 'unknown'; count: number }>;
}

/**
 * One row in the address picker. Reporters search for where they actually are;
 * `area` is the coarser settlement the report is filed and clustered under, so
 * a street-level pick still joins its neighbours' cluster instead of forming a
 * cluster of one.
 */
export interface PlaceSuggestion {
	/** The line shown in the list, e.g. "Sunset Drive, Coral Harbour". */
	label: string;
	/** Grouping key: what clustering, area pages and follow-alerts run on. */
	area: string;
	island: string;
	latitude: number;
	longitude: number;
	/** 'local' comes from the built-in settlement list and works offline. */
	kind: 'local' | 'street';
}

export interface NewReportInput {
	sessionId: string;
	source: ReportSource;
	issueType: IssueType;
	island: string;
	area: string;
	latitude?: number | null;
	longitude?: number | null;
	description?: string | null;
	photoUrls?: string[];
	/**
	 * Idempotency key minted by the browser, stable across every retry of one
	 * report attempt. Lets a retry after a lost response resolve to the report
	 * already stored instead of writing a second one. Absent for WhatsApp,
	 * admin and API reports.
	 */
	clientReportId?: string | null;
	/** How the reporter found LightWatch; absent when not known. */
	attribution?: Attribution | null;
}
