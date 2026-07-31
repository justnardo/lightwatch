import { ISLANDS } from '$lib/constants';

/**
 * URL slugs for the per-area outage pages (/outage/[island]/[area]).
 *
 * Area names are community-typed free text, so the slug is a lossy,
 * lowercase, hyphenated form ("Pinewood Gardens" → "pinewood-gardens").
 * Pages resolve a slug back to the canonical stored name by slugifying
 * candidates and comparing — never by de-slugifying.
 */
export function slugify(name: string): string {
	return name
		.toLowerCase()
		.normalize('NFD')
		.replace(/[̀-ͯ]/g, '')
		.replace(/[^a-z0-9]+/g, '-')
		.replace(/^-+|-+$/g, '');
}

/** Canonical island name for a slug, or null if it isn't a known island. */
export function islandFromSlug(slug: string): string | null {
	return ISLANDS.find((island) => slugify(island) === slug) ?? null;
}

/** Path to an area's outage page. */
export function areaPath(island: string, area: string): string {
	return `/outage/${slugify(island)}/${slugify(area)}`;
}
