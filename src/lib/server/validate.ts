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
import type { NewReportInput, ReportSource } from '$lib/types';

const MAX_AREA_LEN = 80;
const MAX_DESCRIPTION_LEN = 500;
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
	// The area must be a real settlement ON THE SELECTED ISLAND. Free text let
	// places land on the wrong island (a Nassau hotel filed under Grand Bahama),
	// which corrupts that island's map pins, area pages and rollups. Store the
	// canonical spelling so "fox hill" and "Fox Hill" are one area, not two.
	const area = knownArea(island, rawArea);
	if (!area) {
		const elsewhere = islandsWithArea(rawArea);
		if (elsewhere.length > 0) {
			return {
				ok: false,
				error: `${rawArea} is in ${elsewhere.join(' / ')}, not ${island}. Please pick the right island, or choose an area on ${island}.`
			};
		}
		return {
			ok: false,
			error: `We don't have "${rawArea}" listed under ${island}. Please choose your area from the list.`
		};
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

	return {
		ok: true,
		input: { sessionId, source, issueType: body.issueType, island, area, latitude, longitude, description, photoUrls }
	};
}
