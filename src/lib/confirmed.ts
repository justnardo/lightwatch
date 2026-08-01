/**
 * Per-browser record of outage events this person already reported or
 * confirmed. Pure UX: the server independently dedupes by session, but this
 * lets every surface (map sidebar, area pages) show "you're already counted"
 * instead of offering a pointless second confirm.
 */

const KEY = 'lw-confirmed';

export function getConfirmedMap(): Record<string, boolean> {
	try {
		return JSON.parse(localStorage.getItem(KEY) ?? '{}');
	} catch {
		return {};
	}
}

export function markConfirmed(eventId: string): Record<string, boolean> {
	const map = { ...getConfirmedMap(), [eventId]: true };
	localStorage.setItem(KEY, JSON.stringify(map));
	return map;
}
