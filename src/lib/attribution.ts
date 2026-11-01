/**
 * Report attribution — how did this reporter find LightWatch?
 *
 * The browser remembers the last *non-direct* way it arrived (a Google
 * search, a WhatsApp share, a push alert…) and sends it with each report.
 * Last-non-direct is the usual analytics convention: someone who found us on
 * Google and then came back by typing the URL still counts as "search", which
 * is the question we actually want answered — what brings new reporters in.
 *
 * Only a coarse channel plus a short source label is kept (e.g. "search" /
 * "google"). No full URLs, search terms or anything tying a report to a
 * person; the referrer is reduced to its hostname before it is stored.
 */

import { readJson, writeItem } from '$lib/safeStorage';

export const ACQ_CHANNELS = [
	'search',
	'social',
	'whatsapp',
	'push',
	'referral',
	'direct'
] as const;
export type AcqChannel = (typeof ACQ_CHANNELS)[number];

export interface Attribution {
	channel: AcqChannel;
	/** Short source label: a utm_source or a referrer hostname. */
	detail: string | null;
}

/** How long a remembered touch keeps getting credit for later reports. */
export const ATTRIBUTION_TTL_DAYS = 30;
const STORAGE_KEY = 'lw_attr';
const DETAIL_RE = /^[a-z0-9._:-]{1,64}$/;

const SEARCH_RE =
	/(^|\.)(google\.[a-z.]+|bing\.com|duckduckgo\.com|yahoo\.com|yandex\.[a-z.]+|ecosia\.org|baidu\.com|search\.brave\.com)$|googlequicksearchbox/;
const SOCIAL_RE =
	/(^|\.)(facebook\.com|fb\.me|instagram\.com|t\.co|x\.com|twitter\.com|tiktok\.com|linkedin\.com|lnkd\.in|threads\.net|reddit\.com|youtube\.com|snapchat\.com)$/;
const WHATSAPP_RE = /(^|\.)(whatsapp\.com|wa\.me)$/;

/** Lowercase, strip "www.", and drop anything that isn't a safe label. */
export function cleanDetail(value: unknown): string | null {
	if (typeof value !== 'string') return null;
	const v = value.trim().toLowerCase().replace(/^www\./, '').slice(0, 64);
	return DETAIL_RE.test(v) ? v : null;
}

function hostOf(referrer: string): string | null {
	if (!referrer) return null;
	try {
		// android-app://com.google.android.googlequicksearchbox parses with the
		// package name as host, which SEARCH_RE recognises.
		return new URL(referrer).hostname.toLowerCase().replace(/^www\./, '') || null;
	} catch {
		return null;
	}
}

function channelForHost(host: string): AcqChannel {
	if (SEARCH_RE.test(host)) return 'search';
	if (WHATSAPP_RE.test(host)) return 'whatsapp';
	if (SOCIAL_RE.test(host)) return 'social';
	return 'referral';
}

function channelForUtm(source: string, medium: string | null): AcqChannel {
	if (source === 'push' || medium === 'notification') return 'push';
	if (source.startsWith('whatsapp') || source === 'wa') return 'whatsapp';
	if (SEARCH_RE.test(source) || source === 'google' || source === 'bing') return 'search';
	if (
		SOCIAL_RE.test(source) ||
		['facebook', 'fb', 'instagram', 'ig', 'x', 'twitter', 'tiktok', 'linkedin', 'threads'].includes(
			source
		)
	) {
		return 'social';
	}
	return 'referral';
}

/**
 * Classify one page landing. Returns null when the landing carries no new
 * information — internal navigation or a direct visit — so it never
 * overwrites a remembered touch.
 */
export function classifyLanding(url: URL, referrer: string): Attribution | null {
	const utmSource = cleanDetail(url.searchParams.get('utm_source'));
	if (utmSource) {
		const medium = cleanDetail(url.searchParams.get('utm_medium'));
		return { channel: channelForUtm(utmSource, medium), detail: utmSource };
	}
	const host = hostOf(referrer);
	if (!host || host === url.hostname.toLowerCase().replace(/^www\./, '')) return null;
	return { channel: channelForHost(host), detail: cleanDetail(host) };
}

interface StoredTouch extends Attribution {
	at: number;
}

/** Browser only: remember this landing if it says how the visitor arrived. */
export function captureLanding(url: URL, referrer: string, now = Date.now()): void {
	const touch = classifyLanding(url, referrer);
	if (!touch) return;
	writeItem(STORAGE_KEY, JSON.stringify({ ...touch, at: now } satisfies StoredTouch));
}

/** Browser only: the attribution to send with a report right now. */
export function currentAttribution(now = Date.now()): Attribution {
	const stored = readJson<StoredTouch | null>(STORAGE_KEY, null);
	if (
		stored &&
		typeof stored.at === 'number' &&
		now - stored.at <= ATTRIBUTION_TTL_DAYS * 86_400_000 &&
		(ACQ_CHANNELS as readonly string[]).includes(stored.channel)
	) {
		return { channel: stored.channel, detail: cleanDetail(stored.detail) };
	}
	return { channel: 'direct', detail: null };
}

/**
 * Server side: accept the client's claim only in the expected shape. Anything
 * malformed becomes null ("unknown") rather than failing the report — a
 * report about a real outage matters more than where its sender came from.
 */
export function parseAttribution(raw: unknown): Attribution | null {
	if (typeof raw !== 'object' || raw === null) return null;
	const { channel, detail } = raw as Record<string, unknown>;
	if (typeof channel !== 'string' || !(ACQ_CHANNELS as readonly string[]).includes(channel)) {
		return null;
	}
	return { channel: channel as AcqChannel, detail: cleanDetail(detail) };
}

/** What gets stored for a report: the client's claim, or the bot for WhatsApp. */
export function attributionForReport(input: {
	source: string;
	attribution?: Attribution | null;
}): Attribution | null {
	if (input.attribution) return input.attribution;
	if (input.source === 'whatsapp') return { channel: 'whatsapp', detail: 'bot' };
	return null;
}
