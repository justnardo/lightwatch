<script lang="ts">
	import type { Map as LeafletMap, LayerGroup } from 'leaflet';
	import {
		BAHAMAS_BOUNDS,
		EVENT_STATUS_META,
		ISSUE_TYPES,
		NASSAU_CENTER,
		REPORT_STATUS_META
	} from '$lib/constants';
	import { timeAgo } from '$lib/format';
	import { ISSUE_ICON_SVG } from '$lib/icons';
	import type { OutageEvent, PublicReport } from '$lib/types';

	let {
		reports,
		events,
		filter = 'all'
	}: {
		reports: PublicReport[];
		events: OutageEvent[];
		filter?: 'all' | 'power_loss' | 'streetlight';
	} = $props();

	let container: HTMLDivElement;
	let map: LeafletMap | null = null;
	let leaflet: typeof import('leaflet') | null = null;
	let eventLayer: LayerGroup | null = null;
	let reportLayer: LayerGroup | null = null;

	function escapeHtml(s: string): string {
		return s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
	}

	function eventPopup(e: OutageEvent): string {
		const meta = EVENT_STATUS_META[e.status];
		const type = e.dominantIssueType ? ISSUE_TYPES[e.dominantIssueType].label : 'Grid issue';
		return `
			<div style="min-width:190px">
				<div style="font-weight:800;color:#1b2a6b">${escapeHtml(e.area)}</div>
				<div style="font-size:12px;color:#475569">${escapeHtml(e.island)}</div>
				<div style="margin-top:6px;display:inline-block;padding:2px 8px;border-radius:999px;font-size:11px;font-weight:700;color:white;background:${meta.color}">${meta.label}</div>
				<div style="margin-top:6px;font-size:12px;color:#334155">
					Mostly <b>${type}</b><br/>
					${e.reportCount} report${e.reportCount === 1 ? '' : 's'} · ${e.uniqueReporterCount} reporter${e.uniqueReporterCount === 1 ? '' : 's'}<br/>
					Last report ${timeAgo(e.lastReportedAt)}
				</div>
			</div>`;
	}

	function reportPopup(r: PublicReport): string {
		const meta = REPORT_STATUS_META[r.status];
		const type = ISSUE_TYPES[r.issueType];
		return `
			<div style="min-width:180px">
				<div style="font-weight:800;color:#1b2a6b;display:flex;align-items:center;gap:6px">${ISSUE_ICON_SVG[r.issueType]} ${type.label}</div>
				<div style="font-size:12px;color:#475569">${escapeHtml(r.area)}, ${escapeHtml(r.island)}</div>
				<div style="margin-top:6px;display:inline-block;padding:2px 8px;border-radius:999px;font-size:11px;font-weight:700;color:white;background:${meta.color}">${meta.label}</div>
				${r.description ? `<div style="margin-top:6px;font-size:12px;color:#334155;font-style:italic">“${escapeHtml(r.description)}”</div>` : ''}
				<div style="margin-top:4px;font-size:11px;color:#64748b">${timeAgo(r.createdAt)} · location approximate</div>
			</div>`;
	}

	function render(): void {
		if (!leaflet || !map || !eventLayer || !reportLayer) return;
		const L = leaflet;
		eventLayer.clearLayers();
		reportLayer.clearLayers();

		const visibleEvents = events.filter(
			(e) =>
				e.status !== 'expired' &&
				e.centerLatitude !== null &&
				e.centerLongitude !== null &&
				(filter === 'all' || e.issueFamily === filter)
		);

		for (const e of visibleEvents) {
			const gold = e.issueFamily === 'power_loss';
			const verified = e.status === 'active';
			const resolvedish = e.status === 'resolved';
			const size = verified ? Math.min(26 + e.uniqueReporterCount * 3, 46) : 20;
			const color = resolvedish ? '#16a34a' : gold ? '#f5a800' : '#29abe2';
			const pulseClass = verified ? (gold ? 'lw-pulse' : 'lw-pulse-sky') : '';
			const icon = L.divIcon({
				className: '',
				iconSize: [size, size],
				iconAnchor: [size / 2, size / 2],
				html: `<div class="${pulseClass}" style="width:${size}px;height:${size}px;border-radius:9999px;background:${color};opacity:${resolvedish ? 0.55 : 0.9};border:3px solid white;box-sizing:border-box;display:flex;align-items:center;justify-content:center;color:white;font-weight:800;font-size:${size > 30 ? 13 : 10}px;font-family:system-ui">${verified ? e.uniqueReporterCount : ''}</div>`
			});
			L.marker([e.centerLatitude!, e.centerLongitude!], { icon, zIndexOffset: verified ? 500 : 100 })
				.bindPopup(eventPopup(e))
				.addTo(eventLayer);
		}

		const visibleReports = reports.filter(
			(r) =>
				r.latitude !== null &&
				r.longitude !== null &&
				r.status !== 'expired' &&
				(filter === 'all' ||
					r.issueFamily === filter ||
					(filter === 'power_loss' && r.issueFamily === 'appliance_damage'))
		);

		for (const r of visibleReports) {
			const meta = REPORT_STATUS_META[r.status];
			L.circleMarker([r.latitude!, r.longitude!], {
				radius: 5,
				color: 'white',
				weight: 1.5,
				fillColor: meta.color,
				fillOpacity: 0.85
			})
				.bindPopup(reportPopup(r))
				.addTo(reportLayer);
		}
	}

	$effect(() => {
		let cancelled = false;
		(async () => {
			const mod = await import('leaflet');
			await import('leaflet/dist/leaflet.css');
			if (cancelled) return;
			leaflet = mod.default ?? mod;
			// The map is locked to The Bahamas: panning bounces back at the
			// borders and you can't zoom out past the archipelago.
			const bahamas = leaflet.latLngBounds(
				[BAHAMAS_BOUNDS.minLat, BAHAMAS_BOUNDS.minLng],
				[BAHAMAS_BOUNDS.maxLat, BAHAMAS_BOUNDS.maxLng]
			);
			map = leaflet.map(container, {
				zoomControl: true,
				attributionControl: true,
				maxBounds: bahamas,
				maxBoundsViscosity: 1.0,
				minZoom: 6
			});
			map.setView(NASSAU_CENTER, 12);
			leaflet
				.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
					maxZoom: 18,
					attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'
				})
				.addTo(map);
			reportLayer = leaflet.layerGroup().addTo(map);
			eventLayer = leaflet.layerGroup().addTo(map);
			render();
		})();
		return () => {
			cancelled = true;
			map?.remove();
			map = null;
		};
	});

	// Re-render markers whenever data or filter changes.
	$effect(() => {
		void reports;
		void events;
		void filter;
		render();
	});
</script>

<div bind:this={container} class="h-full w-full" aria-label="Outage map of The Bahamas"></div>
