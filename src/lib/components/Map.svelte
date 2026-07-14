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

	// Legend collapses by default so it never crowds a small screen.
	let legendOpen = $state(false);

	function escapeHtml(s: string): string {
		return s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
	}

	function isHeld(e: OutageEvent): boolean {
		// Only an open outage can be "confirmed ongoing" — never a resolved or
		// expired one, even if a hold timestamp lingers.
		const open =
			e.status === 'active' || e.status === 'monitoring' || e.status === 'possibly_restored';
		return open && e.heldUntil !== null && new Date(e.heldUntil).getTime() > Date.now();
	}

	function eventPopup(e: OutageEvent): string {
		const meta = EVENT_STATUS_META[e.status];
		const type = e.dominantIssueType ? ISSUE_TYPES[e.dominantIssueType].label : 'Grid issue';
		const held = isHeld(e)
			? `<div style="margin-top:6px;display:inline-block;padding:2px 8px;border-radius:999px;font-size:11px;font-weight:700;color:white;background:#f5a800">📌 Confirmed ongoing</div>`
			: '';
		const note = e.moderatorNote
			? `<div style="margin-top:8px;padding:6px 8px;border-radius:8px;background:#fff7e6;border:1px solid #f5d78a;font-size:12px;color:#334155"><b>Moderator update:</b> ${escapeHtml(e.moderatorNote)}</div>`
			: '';
		return `
			<div style="min-width:190px">
				<div style="font-weight:800;color:#1b2a6b">${escapeHtml(e.area)}</div>
				<div style="font-size:12px;color:#475569">${escapeHtml(e.island)}</div>
				<div style="margin-top:6px;display:inline-block;padding:2px 8px;border-radius:999px;font-size:11px;font-weight:700;color:white;background:${meta.color}">${meta.label}</div>
				${held}
				<div style="margin-top:6px;font-size:12px;color:#334155">
					Mostly <b>${type}</b><br/>
					${e.reportCount} report${e.reportCount === 1 ? '' : 's'} · ${e.uniqueReporterCount} reporter${e.uniqueReporterCount === 1 ? '' : 's'}<br/>
					Last report ${timeAgo(e.lastReportedAt)}
				</div>
				${note}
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

	/**
	 * Distinct marker per lifecycle stage, so a fresh cluster and a fading one
	 * never look alike (see the legend below):
	 *   active            — solid, pulsing, sized by reporters, shows count
	 *   monitoring        — solid dot, no pulse
	 *   possibly_restored — hollow dashed ring, faded ("maybe back on")
	 *   resolved          — faded solid green with a check
	 * Colour still encodes the issue: gold = power, sky = streetlight.
	 */
	function eventMarker(e: OutageEvent): { size: number; html: string; z: number } {
		const gold = e.issueFamily === 'power_loss';
		const familyColor = gold ? '#f5a800' : '#29abe2';

		// A moderator "confirmed ongoing" hold takes visual precedence: solid,
		// non-fading, with an outer ring so it stands out as moderator-verified.
		if (isHeld(e)) {
			const size = 24;
			return {
				size,
				z: 600,
				html: `<div style="width:${size}px;height:${size}px;border-radius:9999px;background:${familyColor};border:3px solid white;box-shadow:0 0 0 3px ${familyColor};box-sizing:border-box;display:flex;align-items:center;justify-content:center;color:white;font-size:11px;font-family:system-ui">📌</div>`
			};
		}

		if (e.status === 'active') {
			const size = Math.min(26 + e.uniqueReporterCount * 3, 46);
			const pulse = gold ? 'lw-pulse' : 'lw-pulse-sky';
			return {
				size,
				z: 500,
				html: `<div class="${pulse}" style="width:${size}px;height:${size}px;border-radius:9999px;background:${familyColor};opacity:0.9;border:3px solid white;box-sizing:border-box;display:flex;align-items:center;justify-content:center;color:white;font-weight:800;font-size:${size > 30 ? 13 : 10}px;font-family:system-ui">${e.uniqueReporterCount}</div>`
			};
		}

		if (e.status === 'possibly_restored') {
			const size = 22;
			return {
				size,
				z: 80,
				html: `<div style="width:${size}px;height:${size}px;border-radius:9999px;background:white;border:3px dashed ${familyColor};opacity:0.75;box-sizing:border-box"></div>`
			};
		}

		if (e.status === 'resolved') {
			const size = 18;
			return {
				size,
				z: 60,
				html: `<div style="width:${size}px;height:${size}px;border-radius:9999px;background:#16a34a;opacity:0.5;border:3px solid white;box-sizing:border-box;display:flex;align-items:center;justify-content:center;color:white;font-size:10px;font-weight:800;font-family:system-ui">✓</div>`
			};
		}

		// monitoring (gathering reports)
		const size = 20;
		return {
			size,
			z: 100,
			html: `<div style="width:${size}px;height:${size}px;border-radius:9999px;background:${familyColor};opacity:0.9;border:3px solid white;box-sizing:border-box"></div>`
		};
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
			const { size, html, z } = eventMarker(e);
			const icon = L.divIcon({
				className: '',
				iconSize: [size, size],
				iconAnchor: [size / 2, size / 2],
				html
			});
			L.marker([e.centerLatitude!, e.centerLongitude!], { icon, zIndexOffset: z })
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

<div class="relative h-full w-full">
	<div bind:this={container} class="h-full w-full" aria-label="Outage map of The Bahamas"></div>

	<!-- Legend: what the different markers mean -->
	<div class="absolute bottom-3 left-3 z-[1000]">
		{#if legendOpen}
			<div class="w-52 rounded-xl bg-white/95 p-3 shadow-lg ring-1 ring-slate-200 backdrop-blur">
				<div class="mb-2 flex items-center justify-between">
					<span class="text-xs font-extrabold tracking-wide text-navy-700 uppercase">Legend</span>
					<button
						class="text-slate-400 hover:text-navy-700"
						onclick={() => (legendOpen = false)}
						aria-label="Hide legend"
					>
						<svg class="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2.5">
							<path stroke-linecap="round" stroke-linejoin="round" d="M6 18L18 6M6 6l12 12" />
						</svg>
					</button>
				</div>
				<ul class="space-y-1.5 text-[12px] text-slate-600">
					<li class="flex items-center gap-2">
						<span class="flex h-4 w-4 shrink-0 items-center justify-center rounded-full border-2 border-white bg-gold-400 text-[8px] text-white shadow ring-2 ring-gold-400">📌</span>
						<span><b class="text-navy-700">Confirmed ongoing</b> — moderator</span>
					</li>
					<li class="flex items-center gap-2">
						<span class="flex h-4 w-4 shrink-0 items-center justify-center rounded-full border-2 border-white bg-gold-400 text-[8px] font-extrabold text-white shadow ring-1 ring-gold-300">3</span>
						<span><b class="text-navy-700">Verified outage</b> — 3+ reporters</span>
					</li>
					<li class="flex items-center gap-2">
						<span class="h-3.5 w-3.5 shrink-0 rounded-full border-2 border-white bg-gold-400 shadow"></span>
						<span><b class="text-navy-700">Gathering reports</b></span>
					</li>
					<li class="flex items-center gap-2">
						<span class="h-3.5 w-3.5 shrink-0 rounded-full border-2 border-dashed border-gold-400 bg-white opacity-80"></span>
						<span><b class="text-navy-700">Possibly restored</b> — may be back</span>
					</li>
					<li class="flex items-center gap-2">
						<span class="flex h-3.5 w-3.5 shrink-0 items-center justify-center rounded-full border-2 border-white bg-green-600 text-[7px] font-extrabold text-white opacity-60">✓</span>
						<span><b class="text-navy-700">Resolved</b></span>
					</li>
				</ul>
				<div class="mt-2 border-t border-slate-100 pt-2 text-[11px] text-slate-500">
					<span class="font-bold text-gold-600">●</span> Power
					<span class="ml-2 font-bold text-sky-bright">●</span> Streetlight
				</div>
			</div>
		{:else}
			<button
				class="flex items-center gap-1.5 rounded-full bg-white/95 px-3 py-1.5 text-xs font-bold text-navy-700 shadow-lg ring-1 ring-slate-200 backdrop-blur hover:bg-white"
				onclick={() => (legendOpen = true)}
			>
				<svg class="h-3.5 w-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2">
					<path stroke-linecap="round" stroke-linejoin="round" d="M4 6h16M4 12h16M4 18h16" />
				</svg>
				Legend
			</button>
		{/if}
	</div>
</div>
