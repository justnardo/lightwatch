import type { EventStatus, IssueFamily, IssueType, ReportStatus } from './types';

/** Clustering tunables — keep in sync with supabase/migrations/0003_clustering.sql */
export const CLUSTER_WINDOW_HOURS = 3;
export const VERIFY_THRESHOLD = 3;
export const REPORT_TTL_HOURS = 12;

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
		low_voltage: { label: 'Low Voltage', icon: '🔌', family: 'power_loss' },
		broken_streetlight: { label: 'Broken Streetlight', icon: '🌃', family: 'streetlight' },
		grid_issue: { label: 'Other Grid Issue', icon: '🗼', family: 'power_loss' },
		appliance_damage: { label: 'Appliance Damage', icon: '🧊', family: 'appliance_damage' }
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
 * Approximate centroids for seeded/geocoded areas (New Providence).
 * Used by the demo seed and as a fallback location when a reporter
 * doesn't share device coordinates.
 */
export const NP_AREA_COORDS: Record<string, [number, number]> = {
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
