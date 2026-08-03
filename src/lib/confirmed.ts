/**
 * Per-browser record of outage events this person already reported or
 * confirmed. Pure UX: the server independently dedupes by session, but this
 * lets every surface (map sidebar, area pages) show "you're already counted"
 * instead of offering a pointless second confirm.
 */

import { readJson, writeJson } from '$lib/safeStorage';

const KEY = 'lw-confirmed';

export function getConfirmedMap(): Record<string, boolean> {
	return readJson<Record<string, boolean>>(KEY, {});
}

export function markConfirmed(eventId: string): Record<string, boolean> {
	const map = { ...getConfirmedMap(), [eventId]: true };
	// Best-effort: when storage is blocked the caller still gets the updated
	// map for this page view, and the server dedupes by session regardless.
	writeJson(KEY, map);
	return map;
}
