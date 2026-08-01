/**
 * Matching over the built-in settlement list, on the device.
 *
 * This is the half of the address picker that still works when the power is
 * out: no network, no provider key, no cost. Street-level results from a
 * geocoder are layered in underneath these when there's a connection, but a
 * reporter who types "cor" on a dead network still gets Coral Harbour
 * instantly.
 */

import { ISLAND_AREAS } from '$lib/constants';
import type { PlaceSuggestion } from '$lib/types';

/** Fold case and punctuation so "st. anne's" matches "St Annes". */
function fold(s: string): string {
	return s
		.toLowerCase()
		.replace(/[^\p{L}\p{N}]+/gu, ' ')
		.trim();
}

/**
 * Known settlements matching `query`, best first: whole-name matches, then
 * names starting with it, then names containing it. Restricted to `island`
 * when one is chosen, so picking an island narrows the list rather than
 * offering the same name on five different cays.
 */
export function searchLocalPlaces(
	query: string,
	island: string | null,
	limit = 6
): PlaceSuggestion[] {
	const needle = fold(query);
	if (needle.length === 0) return [];
	const islands = island ? [island] : Object.keys(ISLAND_AREAS);
	const scored: Array<{ rank: number; suggestion: PlaceSuggestion }> = [];

	for (const isl of islands) {
		for (const [area, [latitude, longitude]] of Object.entries(ISLAND_AREAS[isl] ?? {})) {
			const hay = fold(area);
			const rank = hay === needle ? 0 : hay.startsWith(needle) ? 1 : hay.includes(needle) ? 2 : -1;
			if (rank < 0) continue;
			scored.push({
				rank,
				suggestion: {
					label: island ? area : `${area}, ${isl}`,
					area,
					island: isl,
					latitude,
					longitude,
					kind: 'local'
				}
			});
		}
	}

	return scored
		.sort((a, b) => a.rank - b.rank || a.suggestion.area.localeCompare(b.suggestion.area))
		.slice(0, limit)
		.map((s) => s.suggestion);
}
