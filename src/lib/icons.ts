/**
 * Custom SVG icon set for issue types — used everywhere the web UI shows an
 * issue (report form, map popups, dashboard, admin). Emoji remain only in
 * plain-text contexts (the WhatsApp menu), where SVG can't render.
 *
 * All icons are 24×24 line icons drawn with currentColor, so they inherit
 * the surrounding text color.
 */

import type { IssueType } from './types';

const svg = (paths: string): string =>
	`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" width="1em" height="1em" style="display:inline-block;vertical-align:-0.125em">${paths}</svg>`;

export const ISSUE_ICON_SVG: Record<IssueType, string> = {
	// Lightning bolt
	power_outage: svg('<path d="M13 2 5 13.5h5.5L10 22l8-11.5h-5.5L13 2z" fill="currentColor" stroke="none"/>'),

	// Small bolt inside circling arrows — power repeatedly cutting off and back on
	power_cycling: svg(
		'<path d="M20 12a8 8 0 1 1-2.4-5.7"/><path d="M20 2.8V7h-4.2"/><path d="M12.9 7.5 9.7 12.4h2.6l-1.2 4.1 3.2-4.9h-2.6l1.2-4.1z" fill="currentColor" stroke="none"/>'
	),

	// Bulb with flicker rays
	flickering_power: svg(
		'<path d="M9.5 17.5v-1.6c0-.8-.4-1.5-1-2.2a5.5 5.5 0 1 1 7 0c-.6.7-1 1.4-1 2.2v1.6"/><path d="M9.5 20.5h5"/><path d="M2.5 7l1.8 1"/><path d="M21.5 7l-1.8 1"/><path d="M12 1v1.5" stroke-dasharray="0.1 2.4"/>'
	),

	// Half-empty battery
	low_voltage: svg(
		'<rect x="2.5" y="8" width="16" height="8" rx="2"/><path d="M21.5 11v2"/><rect x="5" y="10.4" width="4" height="3.2" rx="0.8" fill="currentColor" stroke="none"/>'
	),

	// Street lamp, light off (slash)
	broken_streetlight: svg(
		'<path d="M9 22h4"/><path d="M11 22V9"/><path d="M11 9c0-3 1.5-5 5-5s5 2 5 5h-10z"/><path d="M16 9v2.5"/><path d="M3 3l7 7" stroke-width="2"/>'
	),

	// Transmission tower
	grid_issue: svg(
		'<path d="M8.5 22 12 4l3.5 18"/><path d="M6 22h12"/><path d="M9.3 9.5h5.4"/><path d="M8.4 14.5h7.2"/><path d="M12 4l-5.5 3M12 4l5.5 3"/>'
	),

	// Plug with surge spark
	appliance_damage: svg(
		'<path d="M9 7V3.5"/><path d="M15 7V3.5"/><path d="M6.5 7h11v3a5.5 5.5 0 0 1-11 0V7z"/><path d="M12 15.5V18a3 3 0 0 1-3 3H7"/><path d="M19.5 14.5l-1.5 2.5h2l-1.5 2.5" stroke-width="1.5"/>'
	)
};

/** Colored chip background per family, used by the picker and dashboards. */
export const FAMILY_ICON_COLOR: Record<string, string> = {
	power_loss: '#b57a00',
	streetlight: '#0e7490',
	appliance_damage: '#3550a3'
};
