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
/**
 * How long a lone report stays on the map. BPL restorations usually land
 * within 1–3 hours, so a pin that outlives the outage by half a day reads as
 * stale data — 6h covers a long outage without advertising a finished one.
 * Keep in sync with expire_stale_reports() (supabase/migrations).
 */
export const REPORT_TTL_HOURS = 6;
/** Resolved/restored markers stay on the map this long, then disappear. */
export const RESOLVED_VISIBLE_HOURS = 3;

/** Rate limiting */
export const MAX_REPORTS_PER_HOUR = 5;
export const MAX_WA_MESSAGES_PER_HOUR = 20;

/**
 * Two precisions, deliberately different.
 *
 * What we STORE is what the device measured, to ~1 m: an outage pin that names
 * the wrong street is worse than useless, and clustering, re-centring and the
 * admin map all want the real fix.
 *
 * What we PUBLISH is rounded to ~11 m. Every report on this site is public, so
 * a raw fix on a residential street would announce which house lost power and
 * is therefore likely empty or dark. Eleven metres still lands on the right
 * block without identifying a doorstep.
 */
export function preciseCoord(n: number): number {
	return Math.round(n * 100_000) / 100_000;
}

/** Public map, public API and exports: ~11 m. */
export function roundCoord(n: number): number {
	return Math.round(n * 10_000) / 10_000;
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

/**
 * Curated settlements/neighbourhoods for every island, with approximate
 * centroids.
 *
 * This is the SINGLE source of valid area names. The report form offers
 * exactly these for the selected island, and the server rejects anything
 * else, which enforces two invariants the map depends on:
 *
 *   1. An area can never be filed under an island it doesn't belong to
 *      (no "Cable Beach, Grand Bahama", no "Grand Hyatt, Grand Bahama").
 *   2. A report can never be pinned on an island other than the one it
 *      says it's on — see coordsMatchIsland(), which discards device GPS
 *      that lands on a different island.
 *
 * Coordinates are approximate settlement centres: good enough to place a
 * marker in the right community, not survey data. A missing settlement is
 * one new entry here — deliberately easy to extend as reporters ask.
 *
 * Names are unique per island but may repeat across islands (Bimini and
 * Exuma both have a Williams Town), which is why every lookup takes the
 * island as well as the area.
 */
export const ISLAND_AREAS: Record<string, Record<string, [number, number]>> = {
	'New Providence': {
		Adelaide: [24.998, -77.501],
		'Bacardi Road': [25.0139, -77.3944],
		'Baillou Hill Road': [25.048, -77.352],
		'Bain Town': [25.068, -77.35],
		'Big Pond': [25.0417, -77.3333],
		'Blue Hill Road': [25.0479, -77.3596],
		'Cable Beach': [25.0768, -77.4139],
		Camperdown: [25.0347, -77.2861],
		Carmichael: [25.0069, -77.4022],
		Centreville: [25.068, -77.335],
		Chippingham: [25.072, -77.36],
		'Coral Harbour': [24.9873, -77.4551],
		'Cowpen Road': [25.0106, -77.3606],
		'Downtown Nassau': [25.0781, -77.3386],
		'Eastern Road': [25.0563, -77.2603],
		'Elizabeth Estates': [25.0353, -77.2764],
		Englerston: [25.0577, -77.3428],
		'Faith Avenue': [25.0208, -77.3667],
		'Flamingo Gardens': [25.0269, -77.3639],
		'Fox Hill': [25.048, -77.2884],
		'Gambier Village': [25.059, -77.455],
		'Garden Hills': [25.0246, -77.3903],
		'Gladstone Road': [25.0207, -77.4232],
		'Golden Gates': [25.0091, -77.3801],
		'Grants Town': [25.065, -77.343],
		'Joe Farrington Road': [25.0417, -77.2944],
		'Kennedy Subdivision': [25.0264, -77.3389],
		'Love Beach': [25.057, -77.487],
		'Lyford Cay': [25.026, -77.52],
		Marathon: [25.0533, -77.3211],
		'Nassau East': [25.0472, -77.2778],
		'Nassau Village': [25.0426, -77.3125],
		'Oakes Field': [25.0611, -77.3517],
		Palmdale: [25.0645, -77.3389],
		'Paradise Island': [25.084, -77.32],
		'Pinewood Gardens': [25.0113, -77.3252],
		'Prospect Ridge': [25.0583, -77.3806],
		'Ridgeland Park': [25.0417, -77.3306],
		'Sandilands Village': [25.041, -77.279],
		'Sans Souci': [25.0625, -77.2889],
		'Sea Breeze': [25.0403, -77.2967],
		'Shirley Street': [25.0722, -77.3306],
		'South Beach': [24.9979, -77.3474],
		'Stapledon Gardens': [25.052, -77.37],
		'Tropical Gardens': [25.0292, -77.4028],
		'Village Road': [25.0625, -77.3111],
		'West Bay Street': [25.077, -77.385],
		Winton: [25.0417, -77.2691],
		Yamacraw: [25.03, -77.265],
		'Yellow Elder Gardens': [25.0286, -77.3186]
	},
	'Grand Bahama': {
		Bahamia: [26.5417, -78.6833],
		'Bartlett Hill': [26.5333, -78.7333],
		"Deadman's Reef": [26.5833, -78.8667],
		'Eight Mile Rock': [26.5333, -78.7833],
		'Fortune Bay': [26.5083, -78.6153],
		Freeport: [26.5333, -78.6959],
		Freetown: [26.6, -78.3],
		Hawksbill: [26.5417, -78.7361],
		'High Rock': [26.6167, -78.2833],
		'Holmes Rock': [26.5667, -78.8333],
		Hunters: [26.5306, -78.7222],
		'Lewis Yard': [26.5236, -78.7139],
		Lucaya: [26.5119, -78.6403],
		'Mack Town': [26.5333, -78.7722],
		"McLean's Town": [26.6553, -77.9631],
		'Pelican Point': [26.6167, -78.0333],
		"Pinder's Point": [26.5194, -78.7361],
		"Queen's Cove": [26.5361, -78.7028],
		'Russell Town': [26.5333, -78.7583],
		Seagrape: [26.5389, -78.7194],
		"Smith's Point": [26.5028, -78.6417],
		"Sweeting's Cay": [26.5667, -77.8833],
		'Water Cay': [26.6833, -78.0167],
		'West End': [26.6875, -78.9767],
		'Williams Town': [26.5, -78.6528]
	},
	Abaco: {
		'Bahama Palm Shores': [26.2167, -77.1],
		Blackwood: [26.8333, -77.4667],
		'Casuarina Point': [26.3, -77.1],
		'Cedar Harbour': [26.9167, -77.5333],
		'Cherokee Sound': [26.2667, -77.05],
		'Coopers Town': [26.8739, -77.5117],
		'Crown Haven': [26.9833, -77.6167],
		'Dundas Town': [26.5486, -77.0819],
		'Fox Town': [26.9667, -77.6],
		'Grand Cay': [27.2167, -78.3333],
		'Great Guana Cay': [26.6667, -77.1167],
		'Green Turtle Cay': [26.7667, -77.3333],
		'Hope Town': [26.5333, -76.9667],
		'Little Harbour': [26.3333, -76.9833],
		'Man-O-War Cay': [26.5917, -77.0],
		'Marsh Harbour': [26.5412, -77.0636],
		"Moore's Island": [26.3167, -77.5333],
		'Mount Hope': [26.9, -77.5167],
		'Murphy Town': [26.5556, -77.0806],
		'Sandy Point': [26.0122, -77.3983],
		'Spring City': [26.5028, -77.0667],
		'Treasure Cay': [26.6667, -77.3],
		'Wood Cay': [26.9333, -77.5667]
	},
	Eleuthera: {
		'Alice Town (Hatchet Bay)': [25.35, -76.4833],
		'Bannerman Town': [24.6667, -76.1667],
		Current: [25.4167, -76.7833],
		'Deep Creek': [24.7833, -76.2333],
		"Governor's Harbour": [25.1947, -76.2447],
		'Green Castle': [24.75, -76.2667],
		'Gregory Town': [25.3903, -76.5711],
		'Hatchet Bay': [25.3492, -76.4939],
		'James Cistern': [25.3167, -76.4],
		'Lower Bogue': [25.4167, -76.6667],
		'North Eleuthera': [25.475, -76.6833],
		'Palmetto Point': [25.15, -76.1833],
		'Rainbow Bay': [25.3167, -76.4333],
		'Rock Sound': [24.9, -76.2],
		'Savannah Sound': [25.0667, -76.15],
		'Tarpum Bay': [25.0167, -76.1833],
		'The Bluff': [25.4333, -76.65],
		'Upper Bogue': [25.4333, -76.6833],
		'Wemyss Bight': [24.8333, -76.15],
		'Windermere Island': [25.05, -76.1333]
	},
	Exuma: {
		Barraterre: [23.7333, -76.0333],
		'Black Point': [24.0928, -76.4033],
		"Farmer's Hill": [23.6, -75.8667],
		Forest: [23.4667, -75.7667],
		'George Town': [23.5167, -75.7833],
		"Hooper's Bay": [23.5167, -75.8],
		"Little Farmer's Cay": [23.9667, -76.3167],
		'Moss Town': [23.5333, -75.8333],
		'Mount Thompson': [23.5833, -75.85],
		Ramsey: [23.55, -75.8167],
		'Rolle Town': [23.4833, -75.7333],
		Rolleville: [23.6667, -75.9167],
		'Staniel Cay': [24.1697, -76.4433],
		Steventon: [23.6333, -75.9],
		'Williams Town': [23.4333, -75.7333]
	},
	Andros: {
		'Andros Town': [24.7, -77.7667],
		'Behring Point': [24.4333, -77.75],
		'Cargill Creek': [24.4667, -77.7667],
		'Congo Town': [24.15, -77.5833],
		'Deep Creek': [24.05, -77.5],
		'Driggs Hill': [24.1833, -77.6],
		'Fresh Creek': [24.7333, -77.7667],
		'Kemps Bay': [24.0333, -77.5333],
		'Long Bay Cays': [23.95, -77.5],
		'Lowe Sound': [25.1667, -78.0333],
		'Mangrove Cay': [24.2333, -77.6833],
		'Mastic Point': [25.05, -78.0167],
		'Moxey Town': [24.2667, -77.65],
		"Nicholl's Town": [25.1333, -78.05],
		'Red Bays': [25.0833, -78.2333],
		'San Andros': [25.0667, -78.05],
		'Stafford Creek': [24.9, -77.95],
		'Staniard Creek': [24.8167, -77.9]
	},
	'Long Island': {
		'Burnt Ground': [23.5833, -75.3333],
		Cartwrights: [23.4167, -75.2167],
		'Clarence Town': [23.1069, -74.9847],
		"Deadman's Cay": [23.1783, -75.0947],
		Glintons: [23.6167, -75.35],
		Grays: [23.4, -75.2],
		"Hamilton's": [23.0667, -74.9],
		'Mangrove Bush': [23.15, -75.05],
		McKanns: [23.25, -75.1167],
		"O'Neills": [23.2, -75.1],
		"Petty's": [23.2833, -75.1167],
		Roses: [23.2167, -75.1],
		'Salt Pond': [23.3333, -75.15],
		Seymours: [23.6, -75.35],
		Simms: [23.5, -75.25],
		'Stella Maris': [23.5581, -75.2694]
	},
	'Cat Island': {
		"Arthur's Town": [24.6231, -75.6717],
		"Bennett's Harbour": [24.5333, -75.6333],
		Dumfries: [24.2, -75.35],
		Knowles: [24.4667, -75.5833],
		'New Bight': [24.3167, -75.4167],
		'Old Bight': [24.2833, -75.4],
		'Orange Creek': [24.65, -75.7],
		'Port Howe': [24.15, -75.3],
		"Smith's Bay": [24.35, -75.4667],
		'Tea Bay': [24.4, -75.5]
	},
	Bimini: {
		'Alice Town': [25.7264, -79.2986],
		'Bailey Town': [25.7417, -79.3],
		'Cat Cay': [25.55, -79.2833],
		'Porgy Bay': [25.735, -79.295],
		'South Bimini': [25.7, -79.2667]
	},
	'Berry Islands': {
		"Bullock's Harbour": [25.8253, -77.8331],
		'Chub Cay': [25.4053, -77.8836],
		'Great Harbour Cay': [25.75, -77.8333]
	},
	Inagua: {
		'Matthew Town': [20.9494, -73.6725]
	},
	Mayaguana: {
		"Abraham's Bay": [22.3628, -72.9636],
		'Betsy Bay': [22.4, -73.05],
		"Pirate's Well": [22.4167, -73.0167]
	},
	Acklins: {
		Chesters: [22.5667, -73.9333],
		'Delectable Bay': [22.5, -73.9333],
		'Hard Hill': [22.4167, -73.95],
		'Lovely Bay': [22.6, -73.9],
		"Mason's Bay": [22.3833, -73.9333],
		Pinefield: [22.5833, -73.9167],
		'Salina Point': [22.15, -74.05],
		'Snug Corner': [22.5333, -73.9667],
		'Spring Point': [22.4425, -73.9711]
	},
	'Crooked Island': {
		'Cabbage Hill': [22.7333, -74.2333],
		'Church Grove': [22.75, -74.15],
		'Colonel Hill': [22.7458, -74.1994],
		'Landrail Point': [22.8167, -74.3333],
		"Major's Cay": [22.7667, -74.1],
		'True Blue': [22.7333, -74.1167]
	},
	'San Salvador': {
		'Cockburn Town': [24.0511, -74.5289],
		'Sugar Loaf': [24.0167, -74.5333],
		'United Estates': [24.1333, -74.45],
		'Victoria Hill': [24.0833, -74.4833]
	},
	'Rum Cay': {
		'Port Nelson': [23.6431, -74.8375]
	},
	'Ragged Island': {
		'Duncan Town': [22.1908, -75.7278]
	},
	'Harbour Island': {
		'Dunmore Town': [25.5, -76.6333]
	},
	'Spanish Wells': {
		'Russell Island': [25.5333, -76.7833],
		'Spanish Wells': [25.5417, -76.75]
	}
};

/** Approximate centroids for every New Providence area. */
export const NP_AREA_COORDS: Record<string, [number, number]> = ISLAND_AREAS['New Providence'];

/** Canonical New Providence area names, alphabetical. */
export const NP_AREAS: readonly string[] = Object.keys(NP_AREA_COORDS).sort((a, b) =>
	a.localeCompare(b)
);

/** Valid area names for an island, alphabetical. Empty for an unknown island. */
export function areasForIsland(island: string): string[] {
	return Object.keys(ISLAND_AREAS[island] ?? {}).sort((a, b) => a.localeCompare(b));
}

/**
 * Canonical area name if `area` is a valid area of `island`, else null.
 * Case- and whitespace-insensitive so "  fox hill " resolves to "Fox Hill".
 */
export function knownArea(island: string, area: string): string | null {
	const areas = ISLAND_AREAS[island];
	if (!areas) return null;
	const wanted = area.trim().toLowerCase();
	return Object.keys(areas).find((k) => k.toLowerCase() === wanted) ?? null;
}

/**
 * Islands that have an area by this name — powers the "Cable Beach is in New
 * Providence, not Grand Bahama" correction instead of a blank rejection.
 */
export function islandsWithArea(area: string): string[] {
	const wanted = area.trim().toLowerCase();
	return Object.entries(ISLAND_AREAS)
		.filter(([, areas]) => Object.keys(areas).some((k) => k.toLowerCase() === wanted))
		.map(([island]) => island);
}

/** Centroid of a valid island/area pair, else null. */
export function areaCoords(island: string, area: string): [number, number] | null {
	const canonical = knownArea(island, area);
	return canonical ? ISLAND_AREAS[island][canonical] : null;
}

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
 * Nearest known area on an island to a coordinate, with its distance.
 * Used to pre-fill / sanity-check the report form's area field when the
 * reporter shares device location — a suggestion, not ground truth.
 */
export function nearestArea(
	island: string,
	lat: number,
	lng: number
): { area: string; distanceKm: number } | null {
	let best: { area: string; distanceKm: number } | null = null;
	for (const [area, [aLat, aLng]] of Object.entries(ISLAND_AREAS[island] ?? {})) {
		const km = distanceKm(lat, lng, aLat, aLng);
		if (best === null || km < best.distanceKm) best = { area, distanceKm: km };
	}
	return best;
}

/** Nearest New Providence area to a coordinate. */
export function nearestNPArea(
	lat: number,
	lng: number
): { area: string; distanceKm: number } | null {
	return nearestArea('New Providence', lat, lng);
}

/** Case-insensitive lookup of a typed area against the known NP centroids. */
export function knownNPArea(area: string): string | null {
	return knownArea('New Providence', area);
}

/**
 * Best-guess island for a coordinate: the island with the closest reference
 * point — every curated settlement centroid plus the island centroid — using
 * an equirectangular approximation (fine at Bahamas scale). Returns null
 * outside the Bahamas bounding box.
 *
 * Settlement-level anchors matter because a single centroid misassigns the
 * far ends of long islands to small neighbours (Gregory Town in north
 * Eleuthera is nearer the Harbour Island centroid than Eleuthera's own).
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
		const anchors = [centroid, ...Object.values(ISLAND_AREAS[island] ?? {})];
		for (const [iLat, iLng] of anchors) {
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

/**
 * How far a device GPS fix may sit from the nearest reference point of the
 * island it claims to be on. Generous: covers a reporter between settlements
 * on a long island, while still catching a wrong-island pin (the closest
 * pair of islands here are tens of km apart).
 */
export const ISLAND_COORD_MAX_KM = 45;

/**
 * Do these coordinates plausibly belong to this island?
 *
 * Guards the invariant that a Grand Bahama report is never pinned in Nassau
 * (or vice versa): the island picker is the reporter's explicit statement of
 * where they are, so a GPS fix that lands on a different island — a mis-tap,
 * a VPN, a stale cached fix — is rejected rather than trusted.
 */
export function coordsMatchIsland(island: string, lat: number, lng: number): boolean {
	if (!ISLAND_COORDS[island]) return false;
	if (nearestIsland(lat, lng) !== island) return false;
	const near = nearestArea(island, lat, lng);
	const centroid = ISLAND_COORDS[island];
	const centroidKm = distanceKm(lat, lng, centroid[0], centroid[1]);
	const km = near ? Math.min(near.distanceKm, centroidKm) : centroidKm;
	return km <= ISLAND_COORD_MAX_KM;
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
 * Fallback coordinates for reports submitted without usable device GPS:
 * the area's own centroid when the island/area pair is valid, otherwise the
 * island centroid nudged deterministically by area name so areas don't stack
 * on one pixel. Always lands on the island the report claims.
 */
export function fallbackCoords(island: string, area: string): [number, number] | null {
	const known = areaCoords(island, area);
	if (known) return known;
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

/**
 * The badge a cluster shows the public.
 *
 * `monitoring` spans everything below VERIFY_THRESHOLD, so no single label is
 * honest across it: with two reporters "Multiple Reports" is right, but with
 * one it announces corroboration that doesn't exist. That matters more than it
 * looks — the whole point of the platform is the line between one person's
 * report and a community-verified outage, and overstating the small end
 * cheapens the verified end. It is also the common case at launch, when nearly
 * every cluster has a single reporter.
 *
 * Pass the cluster's unique reporter count and the label follows the facts.
 * EVENT_STATUS_META stays the canonical map for places that list the statuses
 * generically (the admin status picker), where no one cluster is in view.
 */
export function eventStatusMeta(
	status: EventStatus,
	uniqueReporterCount: number
): { label: string; color: string } {
	const meta = EVENT_STATUS_META[status];
	if (status === 'monitoring' && uniqueReporterCount <= 1) {
		return { label: '1 Report', color: meta.color };
	}
	return meta;
}

export const DISCLAIMER =
	'LightWatch242 is a community reporting platform and is not affiliated with Bahamas Power and Light or any official utility provider. Reports shown are community-submitted and may require verification.';
