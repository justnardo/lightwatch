import type { EventStatus, IssueFamily, IssueType, ReportStatus } from './types';

/** Clustering tunables — keep in sync with supabase/migrations/0003_clustering.sql */
export const CLUSTER_WINDOW_HOURS = 3;

/**
 * Prefix that marks a report as a restoration signal ("power just came
 * back") rather than outage evidence. Reports carrying it are stored with
 * status 'resolved' and excluded from cluster verification counts — a
 * restoration must never help verify or prolong an outage.
 */
export const RESTORED_PREFIX = '[Power restored]';
export const VERIFY_THRESHOLD = 3;
export const REPORT_TTL_HOURS = 12;
/** Resolved/restored markers stay on the map this long, then disappear. */
export const RESOLVED_VISIBLE_HOURS = 6;

/** Rate limiting */
export const MAX_REPORTS_PER_HOUR = 5;
export const MAX_WA_MESSAGES_PER_HOUR = 20;

/** Coordinates are rounded to 3 decimals (~110 m) before leaving the server. */
export function roundCoord(n: number): number {
	return Math.round(n * 1000) / 1000;
}

/** Bahamas bounding box for coordinate validation. */
export const BAHAMAS_BOUNDS = {
	minLat: 20.9,
	maxLat: 27.3,
	minLng: -79.6,
	maxLng: -72.7
} as const;

export const NASSAU_CENTER: [number, number] = [25.0443, -77.3504];

export const ISSUE_TYPES: Record<IssueType, { label: string; icon: string; family: IssueFamily }> =
	{
		power_outage: { label: 'Power Outage', icon: '⚡', family: 'power_loss' },
		flickering_power: { label: 'Flickering Power', icon: '💡', family: 'power_loss' },
		low_voltage: { label: 'Low Voltage', icon: '🪫', family: 'power_loss' },
		broken_streetlight: { label: 'Broken Streetlight', icon: '🔦', family: 'streetlight' },
		grid_issue: { label: 'Other Grid Issue', icon: '⚠️', family: 'power_loss' },
		appliance_damage: { label: 'Appliance Damage', icon: '🔌', family: 'appliance_damage' }
	};

export function familyOf(issueType: IssueType): IssueFamily {
	return ISSUE_TYPES[issueType].family;
}

export function isIssueType(v: unknown): v is IssueType {
	return typeof v === 'string' && v in ISSUE_TYPES;
}

export const ISLANDS = [
	'New Providence',
	'Grand Bahama',
	'Abaco',
	'Eleuthera',
	'Exuma',
	'Andros',
	'Long Island',
	'Cat Island',
	'Bimini',
	'Berry Islands',
	'Inagua',
	'Mayaguana',
	'Acklins',
	'Crooked Island',
	'San Salvador',
	'Rum Cay',
	'Ragged Island',
	'Harbour Island',
	'Spanish Wells'
] as const;

/** Well-known New Providence areas offered as suggestions on the report form. */
export const NP_AREAS = [
	'Adelaide',
	'Baillou Hill Road',
	'Bain Town',
	'Blue Hill Road',
	'Cable Beach',
	'Carmichael',
	'Centreville',
	'Chippingham',
	'Coral Harbour',
	'Downtown Nassau',
	'Eastern Road',
	'Elizabeth Estates',
	'Englerston',
	'Fox Hill',
	'Gambier Village',
	'Garden Hills',
	'Golden Gates',
	'Grants Town',
	'Gladstone Road',
	'Love Beach',
	'Lyford Cay',
	'Marathon',
	'Nassau Village',
	'Oakes Field',
	'Palmdale',
	'Paradise Island',
	'Pinewood Gardens',
	'Sandilands Village',
	'Sea Breeze',
	'South Beach',
	'Stapledon Gardens',
	'West Bay Street',
	'Winton',
	'Yamacraw'
] as const;

/**
 * Approximate centroids for every NP_AREAS entry (New Providence).
 * Used by the demo seed, as a fallback location when a reporter doesn't
 * share device coordinates, and by nearestNPArea() to suggest/sanity-check
 * the report form's area field. Keep in sync with NP_AREAS (enforced by a
 * unit test).
 */
export const NP_AREA_COORDS: Record<string, [number, number]> = {
	Adelaide: [24.998, -77.501],
	'Baillou Hill Road': [25.048, -77.352],
	'Bain Town': [25.068, -77.35],
	Centreville: [25.068, -77.335],
	Chippingham: [25.072, -77.36],
	'Gambier Village': [25.059, -77.455],
	'Grants Town': [25.065, -77.343],
	'Love Beach': [25.057, -77.487],
	'Lyford Cay': [25.026, -77.52],
	'Paradise Island': [25.084, -77.32],
	'Sandilands Village': [25.041, -77.279],
	'Stapledon Gardens': [25.052, -77.37],
	'West Bay Street': [25.077, -77.385],
	Yamacraw: [25.03, -77.265],
	'Pinewood Gardens': [25.0113, -77.3252],
	Carmichael: [25.0069, -77.4022],
	'Fox Hill': [25.048, -77.2884],
	'Cable Beach': [25.0768, -77.4139],
	'Elizabeth Estates': [25.0353, -77.2764],
	'Nassau Village': [25.0426, -77.3125],
	'South Beach': [24.9979, -77.3474],
	'Golden Gates': [25.0091, -77.3801],
	Englerston: [25.0577, -77.3428],
	'Downtown Nassau': [25.0781, -77.3386],
	Marathon: [25.0533, -77.3211],
	'Sea Breeze': [25.0403, -77.2967],
	'Blue Hill Road': [25.0479, -77.3596],
	Winton: [25.0417, -77.2691],
	'Gladstone Road': [25.0207, -77.4232],
	'Coral Harbour': [24.9873, -77.4551],
	'Eastern Road': [25.0563, -77.2603],
	'Oakes Field': [25.0611, -77.3517],
	Palmdale: [25.0645, -77.3389],
	'Garden Hills': [25.0246, -77.3903]
};

/**
 * Approximate centroids for every island, so Family Island reports submitted
 * without device GPS still appear on the map at island level.
 */
export const ISLAND_COORDS: Record<string, [number, number]> = {
	'New Providence': [25.0443, -77.3504],
	'Grand Bahama': [26.5333, -78.66],
	Abaco: [26.4009, -77.0955],
	Eleuthera: [25.1948, -76.2439],
	Exuma: [23.5167, -75.7667],
	Andros: [24.7, -77.7667],
	'Long Island': [23.1743, -75.0715],
	'Cat Island': [24.4032, -75.4922],
	Bimini: [25.7285, -79.2963],
	'Berry Islands': [25.6242, -77.8262],
	Inagua: [21.0651, -73.3237],
	Mayaguana: [22.3785, -72.9869],
	Acklins: [22.4318, -73.9705],
	'Crooked Island': [22.7477, -74.2035],
	'San Salvador': [24.0526, -74.5325],
	'Rum Cay': [23.6855, -74.8494],
	'Ragged Island': [22.1978, -75.7286],
	'Harbour Island': [25.5001, -76.6349],
	'Spanish Wells': [25.5417, -76.7593]
};

/** Approximate distance in km between two coordinates (equirectangular — fine at Bahamas scale). */
export function distanceKm(lat1: number, lng1: number, lat2: number, lng2: number): number {
	const DEG_KM = 111.32;
	const dLat = lat1 - lat2;
	const dLng = (lng1 - lng2) * Math.cos(((lat1 + lat2) / 2) * (Math.PI / 180));
	return Math.sqrt(dLat * dLat + dLng * dLng) * DEG_KM;
}

/** Only suggest a New Providence area from GPS when a known centroid is this close. */
export const AREA_SUGGEST_MAX_KM = 3;
/** Warn before submitting when the typed NP area's centroid is farther than this from the GPS fix. */
export const AREA_MISMATCH_KM = 2;

/**
 * Nearest known New Providence area to a coordinate, with its distance.
 * Used to pre-fill / sanity-check the report form's area field when the
 * reporter shares device location — a suggestion, not ground truth.
 */
export function nearestNPArea(
	lat: number,
	lng: number
): { area: string; distanceKm: number } | null {
	let best: { area: string; distanceKm: number } | null = null;
	for (const [area, [aLat, aLng]] of Object.entries(NP_AREA_COORDS)) {
		const km = distanceKm(lat, lng, aLat, aLng);
		if (best === null || km < best.distanceKm) best = { area, distanceKm: km };
	}
	return best;
}

/** Case-insensitive lookup of a typed area against the known NP centroids. */
export function knownNPArea(area: string): string | null {
	const wanted = area.trim().toLowerCase();
	return Object.keys(NP_AREA_COORDS).find((k) => k.toLowerCase() === wanted) ?? null;
}

/**
 * Extra reference points for elongated islands, used only by nearestIsland().
 * A single centroid misassigns the far ends of long islands to small
 * neighbours — e.g. Gregory Town (north Eleuthera) is closer to the Harbour
 * Island centroid, and Stella Maris (north Long Island) to Rum Cay's.
 * Approximate settlement coordinates.
 */
const ISLAND_EXTRA_ANCHORS: Record<string, [number, number][]> = {
	Eleuthera: [
		[25.475, -76.683], // North Eleuthera
		[25.383, -76.583], // Gregory Town
		[25.343, -76.492], // Hatchet Bay
		[24.901, -76.201] // Rock Sound
	],
	Andros: [
		[25.141, -78.033], // Nicholl's Town
		[24.231, -77.68], // Mangrove Cay
		[24.09, -77.54] // Kemp's Bay
	],
	Abaco: [
		[26.874, -77.494], // Coopers Town
		[26.01, -77.4] // Sandy Point
	],
	'Grand Bahama': [
		[26.687, -78.977], // West End
		[26.655, -77.963] // McLean's Town
	],
	'Long Island': [
		[23.582, -75.265] // Stella Maris
	],
	Exuma: [
		[24.171, -76.446] // Staniel Cay
	],
	'Cat Island': [
		[24.626, -75.672] // Arthur's Town
	]
};

/**
 * Best-guess island for a coordinate: the island with the closest reference
 * point (centroid plus extra anchors for elongated islands), using an
 * equirectangular approximation (fine at Bahamas scale). Returns null outside
 * the Bahamas bounding box. Used to pre-fill the report form's island picker
 * when the reporter shares device location — it's a suggestion the reporter
 * can override, not ground truth.
 */
export function nearestIsland(lat: number, lng: number): string | null {
	if (
		lat < BAHAMAS_BOUNDS.minLat ||
		lat > BAHAMAS_BOUNDS.maxLat ||
		lng < BAHAMAS_BOUNDS.minLng ||
		lng > BAHAMAS_BOUNDS.maxLng
	) {
		return null;
	}
	const lngScale = Math.cos((lat * Math.PI) / 180);
	let best: string | null = null;
	let bestDist = Infinity;
	for (const [island, centroid] of Object.entries(ISLAND_COORDS)) {
		for (const [iLat, iLng] of [centroid, ...(ISLAND_EXTRA_ANCHORS[island] ?? [])]) {
			const dLat = lat - iLat;
			const dLng = (lng - iLng) * lngScale;
			const dist = dLat * dLat + dLng * dLng;
			if (dist < bestDist) {
				bestDist = dist;
				best = island;
			}
		}
	}
	return best;
}

/** Deterministic small offset from a string, so different areas on the same
 * island land on distinct-but-stable map spots (±~0.025°). */
function areaJitter(area: string): [number, number] {
	let h = 0;
	for (let i = 0; i < area.length; i++) h = (h * 31 + area.charCodeAt(i)) | 0;
	const a = ((h >>> 0) % 1000) / 1000; // 0..1
	const b = ((h >>> 10) % 1000) / 1000;
	return [(a - 0.5) * 0.05, (b - 0.5) * 0.05];
}

/**
 * Fallback coordinates for reports submitted without device GPS:
 * known New Providence area → its centroid; otherwise the island centroid
 * nudged deterministically by area name so areas don't stack on one pixel.
 */
export function fallbackCoords(island: string, area: string): [number, number] | null {
	const known = NP_AREA_COORDS[area];
	if (known && island === 'New Providence') return known;
	const islandCenter = ISLAND_COORDS[island];
	if (!islandCenter) return null;
	const [dLat, dLng] = areaJitter(area);
	return [islandCenter[0] + dLat, islandCenter[1] + dLng];
}

export const REPORT_STATUS_META: Record<ReportStatus, { label: string; color: string }> = {
	reported: { label: 'Reported', color: '#f5a800' },
	possibly_restored: { label: 'Possibly Restored', color: '#29abe2' },
	resolved: { label: 'Resolved', color: '#16a34a' },
	expired: { label: 'Expired', color: '#94a3b8' }
};

export const EVENT_STATUS_META: Record<EventStatus, { label: string; color: string }> = {
	active: { label: 'Verified Outage', color: '#f5a800' },
	monitoring: { label: 'Multiple Reports', color: '#29abe2' },
	possibly_restored: { label: 'Possibly Restored', color: '#818cf8' },
	resolved: { label: 'Resolved', color: '#16a34a' },
	expired: { label: 'Expired', color: '#94a3b8' }
};

export const DISCLAIMER =
	'LightWatch242 is a community reporting platform and is not affiliated with Bahamas Power and Light or any official utility provider. Reports shown are community-submitted and may require verification.';
