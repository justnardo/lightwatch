/**
 * Report input validation — the write gate for every source (web, WhatsApp,
 * admin, api). Returns a typed NewReportInput or a human-readable error.
 */

import {
	BAHAMAS_BOUNDS,
	coordsMatchIsland,
	ISLANDS,
	islandsWithArea,
	isIssueType,
	knownArea
} from '$lib/constants';
import { parseAttribution } from '$lib/attribution';
import type { NewReportInput, ReportSource } from '$lib/types';

const MAX_AREA_LEN = 80;
const MIN_AREA_LETTERS = 2;
const MAX_DESCRIPTION_LEN = 500;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
/** Data-URL photos in demo mode: cap ~2 MB of base64. */
const MAX_PHOTO_LEN = 2_800_000;
const MAX_PHOTOS = 3;

export type ValidationResult =
	| { ok: true; input: NewReportInput }
	| { ok: false; error: string };

/**
 * Descriptions are shown publicly, so strip phone-number-like sequences the
 * reporter may have volunteered. Deliberately conservative: only runs of 7+
 * digits are redacted, so times, dates, counts and street names pass through
 * untouched. Between digits, at most 3 separators (space, tab, dash, dot,
 * parentheses) are allowed — never newlines — so unrelated numbers on
 * different lines are never joined into a false positive.
 */
export function redactContactInfo(text: string): string {
	return text.replace(/[+(]?\d(?:[ \t\-.()]{0,3}\d)+/g, (match) =>
		match.replace(/\D/g, '').length >= 7 ? '[number removed]' : match
	);
}

/**
 * Canonical form for an area that isn't in the curated list. Collapses
 * whitespace, and normalises all-lower/all-upper input to title case so
 * "carmichael", "CARMICHAEL" and "Carmichael" end up as one area instead of
 * three. Mixed-case input is left exactly as typed — the reporter's own
 * capitalisation is usually the right one ("McKinney Drive", "Old Fort Bay").
 *
 * Returns null when there aren't enough letters to be a place name, which
 * keeps "..." and "12" out of the area list.
 */
export function normalizeCustomArea(raw: string): string | null {
	const collapsed = raw.replace(/\s+/g, ' ').trim();
	if (collapsed.replace(/[^\p{L}]/gu, '').length < MIN_AREA_LETTERS) return null;
	const mixedCase = /\p{Ll}/u.test(collapsed) && /\p{Lu}/u.test(collapsed);
	if (mixedCase) return collapsed;
	return collapsed.replace(
		/\p{L}[\p{L}'’-]*/gu,
		(word) => word[0].toUpperCase() + word.slice(1).toLowerCase()
	);
}

export function validateReportInput(
	raw: unknown,
	sessionId: string,
	source: ReportSource
): ValidationResult {
	if (typeof raw !== 'object' || raw === null) {
		return { ok: false, error: 'Invalid request body.' };
	}
	const body = raw as Record<string, unknown>;

	if (!isIssueType(body.issueType)) {
		return { ok: false, error: 'Please choose a valid issue type.' };
	}

	const island = typeof body.island === 'string' ? body.island.trim() : '';
	if (!(ISLANDS as readonly string[]).includes(island)) {
		return { ok: false, error: 'Please choose a valid island.' };
	}

	const rawArea = typeof body.area === 'string' ? body.area.trim() : '';
	if (rawArea.length === 0 || rawArea.length > MAX_AREA_LEN) {
		return { ok: false, error: 'Please tell us the area (up to 80 characters).' };
	}
	// A listed settlement is stored under its canonical spelling, so "fox hill"
	// and "Fox Hill" stay one area rather than two.
	let area = knownArea(island, rawArea);
	if (!area) {
		// An area that is a known settlement of a DIFFERENT island is still
		// refused: that's a mis-tapped island picker, and letting it through
		// pins a Nassau neighbourhood on Grand Bahama's map.
		const elsewhere = islandsWithArea(rawArea);
		if (elsewhere.length > 0) {
			return {
				ok: false,
				error: `${rawArea} is in ${elsewhere.join(' / ')}, not ${island}. Please pick the right island, or choose an area on ${island}.`
			};
		}
		// Otherwise take it as typed. The curated list will never cover every
		// settlement in The Bahamas, and forcing someone whose neighbourhood is
		// missing to pick a listed one instead files their outage in the wrong
		// place — which is worse for the map than an unlisted name.
		area = normalizeCustomArea(rawArea);
		if (!area) {
			return {
				ok: false,
				error: 'Please tell us the area name (e.g. "Carmichael").'
			};
		}
	}

	let description: string | null = null;
	if (typeof body.description === 'string' && body.description.trim().length > 0) {
		description = redactContactInfo(body.description.trim());
		if (description.length > MAX_DESCRIPTION_LEN) {
			return { ok: false, error: 'Description is too long (max 500 characters).' };
		}
	}

	let latitude: number | null = null;
	let longitude: number | null = null;
	if (body.latitude !== undefined && body.latitude !== null) {
		latitude = Number(body.latitude);
		longitude = Number(body.longitude);
		if (
			!Number.isFinite(latitude) ||
			!Number.isFinite(longitude) ||
			latitude < BAHAMAS_BOUNDS.minLat ||
			latitude > BAHAMAS_BOUNDS.maxLat ||
			longitude < BAHAMAS_BOUNDS.minLng ||
			longitude > BAHAMAS_BOUNDS.maxLng
		) {
			return { ok: false, error: 'Location must be within The Bahamas.' };
		}
		// The island picker is the reporter's explicit statement of where they
		// are. A GPS fix that lands on a DIFFERENT island — a mis-tapped island,
		// a VPN, a stale cached fix — would pin a Grand Bahama report in Nassau
		// (or the reverse). Drop the coordinates rather than trust them; the
		// report still files and gets its area's own centroid instead, so the
		// pin always lands on the island the report claims.
		if (latitude !== null && longitude !== null && !coordsMatchIsland(island, latitude, longitude)) {
			latitude = null;
			longitude = null;
		}
	}

	let photoUrls: string[] = [];
	if (Array.isArray(body.photoUrls)) {
		photoUrls = body.photoUrls.filter(
			(p): p is string => typeof p === 'string' && p.startsWith('data:image/')
		);
		if (photoUrls.length > MAX_PHOTOS) {
			return { ok: false, error: 'You can attach up to 3 photos.' };
		}
		if (photoUrls.some((p) => p.length > MAX_PHOTO_LEN)) {
			return { ok: false, error: 'Each photo must be under 2 MB.' };
		}
	}

	// Idempotency key: the browser mints one per report attempt and reuses it on
	// every retry, so a retry after a lost response resolves to the report
	// already stored instead of adding a second one.
	let clientReportId: string | null = null;
	if (typeof body.clientReportId === 'string' && body.clientReportId.length > 0) {
		if (!UUID_RE.test(body.clientReportId)) {
			return { ok: false, error: 'Invalid request body.' };
		}
		clientReportId = body.clientReportId.toLowerCase();
	}

	return {
		ok: true,
		input: {
			sessionId,
			source,
			issueType: body.issueType,
			island,
			area,
			latitude,
			longitude,
			description,
			photoUrls,
			clientReportId,
			// Advisory only — malformed attribution is dropped, never rejected.
			attribution: parseAttribution(body.attribution)
		}
	};
}
