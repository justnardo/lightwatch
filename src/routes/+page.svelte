<script lang="ts">
	import { browser } from '$app/environment';
	import { currentAttribution } from '$lib/attribution';
	import DemoBadge from '$lib/components/DemoBadge.svelte';
	import IssueIcon from '$lib/components/IssueIcon.svelte';
	import LegendItems from '$lib/components/LegendItems.svelte';
	import Map from '$lib/components/Map.svelte';
	import NoticeTicker from '$lib/components/NoticeTicker.svelte';
	import Seo from '$lib/components/Seo.svelte';
	import ShareButtons from '$lib/components/ShareButtons.svelte';
	import { getConfirmedMap, markConfirmed } from '$lib/confirmed';
	import { eventStatusMeta } from '$lib/constants';
	import { timeAgo } from '$lib/format';
	import { areaPath } from '$lib/slug';
	import type { Notice, OutageEvent, PublicReport } from '$lib/types';

	let { data } = $props();

	// Hydrate once from the server load, then live-poll takes over.
	// svelte-ignore state_referenced_locally
	let reports = $state<PublicReport[]>(data.reports);
	// svelte-ignore state_referenced_locally
	let events = $state<OutageEvent[]>(data.events);
	// svelte-ignore state_referenced_locally
	let notices = $state<Notice[]>(data.notices);
	let filter = $state<'all' | 'power_loss' | 'streetlight'>('all');

	const activeEvents = $derived(
		events.filter((e) => e.status === 'active' || e.status === 'monitoring')
	);
	const verifiedCount = $derived(events.filter((e) => e.status === 'active').length);
	const last24h = $derived(
		reports.filter((r) => Date.now() - new Date(r.createdAt).getTime() < 24 * 3600_000).length
	);
	const areasAffected = $derived(new Set(activeEvents.map((e) => `${e.island}|${e.area}`)).size);
	// Whether what's on screen is real, current data. False once a read fails
	// server-side or a poll can't reach us. An outage tracker must never let a
	// failed read look like good news, so every "nothing here" state below is
	// gated on this.
	// svelte-ignore state_referenced_locally
	let live = $state<boolean>(data.live !== false);
	// Fresh launch / all-quiet: nothing on the map yet. Show an inviting state so
	// an empty map reads as "all clear", not "broken" — but only when we know
	// the map is actually empty rather than unreachable.
	const isEmpty = $derived(live && reports.length === 0 && events.length === 0);
	/** Nothing to show AND we couldn't reach the data — our failure, not all-clear. */
	const isUnavailable = $derived(!live && reports.length === 0 && events.length === 0);
	/** We have data from before; it just stopped refreshing. */
	const isStale = $derived(!live && (reports.length > 0 || events.length > 0));

	// Freshness signal: when the data last arrived, against a slow-ticking clock.
	let lastUpdated = $state(Date.now());
	let now = $state(Date.now());
	const updatedAgo = $derived.by(() => {
		const s = Math.max(0, Math.round((now - lastUpdated) / 1000));
		return s < 60 ? `${s}s ago` : `${Math.floor(s / 60)}m ago`;
	});

	async function refresh() {
		try {
			const res = await fetch('/api/reports');
			const body = res.ok ? await res.json().catch(() => null) : null;
			if (!body?.ok) {
				// Degraded (503) or unparseable. Keep the last good data on screen
				// and mark it stale — replacing it with nothing would claim the
				// outages had ended.
				live = false;
				return;
			}
			reports = body.reports;
			events = body.events;
			notices = body.notices ?? [];
			live = true;
			lastUpdated = Date.now();
		} catch {
			// offline — keep showing the last data we had
			live = false;
		}
	}

	// Keep the map live: refetch every 30 s.
	$effect(() => {
		if (!browser) return;
		const poll = setInterval(refresh, 30_000);
		const tick = setInterval(() => (now = Date.now()), 5_000);
		confirmed = getConfirmedMap();
		return () => {
			clearInterval(poll);
			clearInterval(tick);
		};
	});

	// One-tap "me too" confirmation — the lowest-friction path to the
	// 3-unique-reporter verification bar. Posts a minimal report that the
	// clustering engine attaches to this event (same area + family).
	let confirmed = $state<Record<string, boolean>>({});
	let confirming = $state<string | null>(null);
	let confirmError = $state<{ id: string; message: string } | null>(null);

	async function confirmOutage(event: OutageEvent) {
		if (confirming || confirmed[event.id]) return;
		confirming = event.id;
		confirmError = null;
		try {
			const res = await fetch('/api/reports', {
				method: 'POST',
				headers: { 'content-type': 'application/json' },
				body: JSON.stringify({
					issueType:
						event.dominantIssueType ??
						(event.issueFamily === 'streetlight' ? 'broken_streetlight' : 'power_outage'),
					island: event.island,
					area: event.area,
					attribution: currentAttribution()
				})
			});
			const body = await res.json();
			if (!res.ok || !body.ok) {
				confirmError = {
					id: event.id,
					message: body.error ?? 'Could not confirm — please try again.'
				};
				return;
			}
			confirmed = markConfirmed(event.id);
			await refresh();
		} catch {
			confirmError = { id: event.id, message: 'Network error — please try again.' };
		} finally {
			confirming = null;
		}
	}

	const filters = [
		{ key: 'all', label: 'All issues' },
		{ key: 'power_loss', label: '⚡ Power' },
		{ key: 'streetlight', label: '🔦 Streetlights' }
	] as const;

	// Live numbers make the shared message concrete ("3 verified outages")
	// instead of generic marketing copy.
	const mapShareText = $derived(
		verifiedCount > 0
			? `⚡ ${verifiedCount} verified outage ${verifiedCount === 1 ? 'cluster is' : 'clusters are'} live on the LightWatch242 map right now — check if your area is affected:`
			: 'Check the live community outage map for The Bahamas on LightWatch242 — report outages and broken streetlights in 30 seconds:'
	);
</script>

<Seo
	title="LightWatch242 — Live power outage map for The Bahamas"
	description="See community-reported power outages and broken streetlights across The Bahamas in real time. Report in 30 seconds — no account needed — and help your area get verified."
/>

<NoticeTicker {notices} />

<div class="flex flex-col lg:h-[calc(100dvh-6.5rem)] lg:min-h-[540px] lg:flex-row">
	<!-- Map: first on every screen size -->
	<div class="relative h-[52dvh] min-h-[320px] lg:order-2 lg:h-auto lg:flex-1">
		<Map {reports} {events} {filter} />

		{#if isEmpty}
			<!-- Cold-start / all-clear overlay -->
			<div class="pointer-events-none absolute inset-0 z-[900] flex items-center justify-center p-4">
				<div class="pointer-events-auto max-w-xs rounded-2xl bg-white/95 p-5 text-center shadow-xl ring-1 ring-slate-200 backdrop-blur">
					<div class="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-green-100 text-2xl">
						✅
					</div>
					<h2 class="mt-2.5 text-base font-extrabold text-navy-800">All clear right now</h2>
					<p class="mt-1 text-xs leading-relaxed text-slate-500">
						No outages or streetlight issues reported across The Bahamas. If your power or a
						streetlight is out, be the first to put it on the map.
					</p>
					<a
						href="/report"
						class="mt-3 inline-block rounded-xl bg-gold-400 px-4 py-2 text-sm font-extrabold text-navy-900 hover:bg-gold-300"
					>
						<span class="lw-bolt" aria-hidden="true">⚡</span> Report an issue
					</a>
				</div>
			</div>
		{:else if isUnavailable}
			<!-- Data unreachable and nothing cached: say so plainly. An empty map
			     here is our failure, not a statement that the power is on. -->
			<div class="pointer-events-none absolute inset-0 z-[900] flex items-center justify-center p-4">
				<div class="pointer-events-auto max-w-xs rounded-2xl bg-white/95 p-5 text-center shadow-xl ring-1 ring-amber-200 backdrop-blur">
					<div class="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-amber-100 text-2xl">
						⚠️
					</div>
					<h2 class="mt-2.5 text-base font-extrabold text-navy-800">Live data unavailable</h2>
					<p class="mt-1 text-xs leading-relaxed text-slate-500">
						We can't reach the outage database right now, so the map is empty —
						<b class="text-navy-700">this does not mean there are no outages</b>. We're retrying
						every 30 seconds.
					</p>
					<a
						href="/report"
						class="mt-3 inline-block rounded-xl bg-gold-400 px-4 py-2 text-sm font-extrabold text-navy-900 hover:bg-gold-300"
					>
						<span class="lw-bolt" aria-hidden="true">⚡</span> Report an issue
					</a>
				</div>
			</div>
		{/if}

		{#if isStale}
			<!-- We have data, it just stopped refreshing. Keep it on screen. -->
			<div class="absolute inset-x-3 top-3 z-[900] rounded-xl bg-amber-50/95 px-3 py-2 text-center shadow-lg ring-1 ring-amber-200 backdrop-blur">
				<p class="text-[11px] font-bold text-amber-900">
					⚠️ Not updating — showing the last data we received{lastUpdated
						? ` (${updatedAgo})`
						: ''}.
				</p>
			</div>
		{/if}

		<!-- Floating report button (mobile only) — the map stays clean -->
		<a
			href="/report"
			class="absolute right-3 bottom-4 z-[1000] flex items-center gap-1.5 rounded-full bg-gold-400 px-4 py-2.5 text-sm font-extrabold text-navy-900 shadow-xl transition-transform active:scale-95 lg:hidden"
		>
			<span class="lw-bolt" aria-hidden="true">⚡</span> Report
		</a>
	</div>

	<!-- Sidebar -->
	<aside
		class="flex w-full flex-col bg-white lg:order-1 lg:w-[340px] lg:min-w-[340px] lg:border-r lg:border-slate-200"
	>
		<!-- Header block -->
		<div class="bg-gradient-to-br from-navy-800 to-navy-900 px-4 py-4">
			<div class="flex items-center justify-between gap-2">
				<h1 class="text-base font-extrabold text-white">Live Community Map</h1>
				<DemoBadge mode={data.mode} />
			</div>
			<p class="mt-0.5 text-xs text-navy-200">
				Community-reported outages across The Bahamas — updates every 30 seconds.
			</p>
			<div class="mt-3 grid grid-cols-3 gap-2 text-center">
				<!-- Counts read as facts, so show "—" rather than a confident 0 when
				     we have no data to count. -->
				<div class="rounded-xl bg-white/10 px-2 py-2 ring-1 ring-white/10">
					<div class="text-xl font-black text-gold-300 tabular-nums">
						{isUnavailable ? '—' : verifiedCount}
					</div>
					<div class="text-[9px] font-bold tracking-wider text-navy-200 uppercase">Verified</div>
				</div>
				<div class="rounded-xl bg-white/10 px-2 py-2 ring-1 ring-white/10">
					<div class="text-xl font-black text-white tabular-nums">
						{isUnavailable ? '—' : last24h}
					</div>
					<div class="text-[9px] font-bold tracking-wider text-navy-200 uppercase">Reports 24h</div>
				</div>
				<div class="rounded-xl bg-white/10 px-2 py-2 ring-1 ring-white/10">
					<div class="text-xl font-black text-sky-300 tabular-nums">
						{isUnavailable ? '—' : areasAffected}
					</div>
					<div class="text-[9px] font-bold tracking-wider text-navy-200 uppercase">Areas</div>
				</div>
			</div>
			<div class="mt-3 flex gap-1.5" role="group" aria-label="Filter map by issue type">
				{#each filters as f (f.key)}
					<button
						aria-pressed={filter === f.key}
						class="rounded-full px-3 py-1 text-xs font-bold transition-colors {filter === f.key
							? 'bg-gold-400 text-navy-900'
							: 'bg-white/10 text-navy-100 ring-1 ring-white/10 hover:bg-white/20'}"
						onclick={() => (filter = f.key)}
					>
						{f.label}
					</button>
				{/each}
			</div>
		</div>

		<!-- Active areas -->
		<div class="min-h-0 flex-1 overflow-y-auto">
			<div class="flex items-center justify-between px-4 pt-3.5 pb-1.5">
				<h2 class="text-[11px] font-extrabold tracking-wider text-slate-400 uppercase">
					Active areas
				</h2>
				<span class="flex items-center gap-1.5 text-[10px] font-bold">
					<span class="font-semibold text-slate-400">Updated {updatedAgo}</span>
					{#if live}
						<span class="flex items-center gap-1 text-emerald-600">
							<span class="relative flex h-1.5 w-1.5">
								<span class="absolute h-full w-full animate-ping rounded-full bg-emerald-400 opacity-75"></span>
								<span class="relative h-1.5 w-1.5 rounded-full bg-emerald-500"></span>
							</span>
							LIVE
						</span>
					{:else}
						<!-- Never claim LIVE while the data is stale or unreachable. -->
						<span class="flex items-center gap-1 text-amber-600">
							<span class="h-1.5 w-1.5 rounded-full bg-amber-500"></span>
							OFFLINE
						</span>
					{/if}
				</span>
			</div>

			{#if activeEvents.length === 0 && !live}
				<p class="px-4 py-8 text-center text-sm text-amber-700">
					⚠️ Can't load current outages. This is a problem on our side — it doesn't mean the
					power is on.
				</p>
			{:else if activeEvents.length === 0}
				<p class="px-4 py-8 text-center text-sm text-slate-400">
					No active outage clusters right now. 🎉
				</p>
			{:else}
				<ul class="px-3 pb-2">
					{#each activeEvents as event (event.id)}
						{@const meta = eventStatusMeta(event.status, event.uniqueReporterCount)}
						<li
							class="mb-1.5 rounded-xl border-l-4 bg-slate-50 px-3 py-2.5"
							style="border-color:{meta.color}"
						>
							<div class="flex items-center justify-between gap-2">
								<a
									href={areaPath(event.island, event.area)}
									class="flex items-center gap-1.5 truncate text-sm font-bold text-navy-800 hover:underline"
									title="Open the live status page for {event.area}"
								>
									{#if event.dominantIssueType}
										<IssueIcon type={event.dominantIssueType} class="shrink-0 text-slate-400" />
									{/if}
									{event.area}
								</a>
								<span
									class="shrink-0 rounded-full px-2 py-0.5 text-[10px] font-bold text-white"
									style="background:{meta.color}"
								>
									{meta.label}
								</span>
							</div>
							<div class="mt-0.5 text-[11px] text-slate-500">
								{event.island} · {event.uniqueReporterCount}
								reporter{event.uniqueReporterCount === 1 ? '' : 's'} · {timeAgo(event.lastReportedAt)}
							</div>
							{#if confirmed[event.id]}
								<div class="mt-1.5 text-[11px] font-bold text-emerald-600">
									✓ Confirmed — thanks for helping verify this
								</div>
							{:else}
								<button
									onclick={() => confirmOutage(event)}
									disabled={confirming === event.id}
									class="mt-1.5 w-full rounded-lg bg-gold-100 px-2.5 py-1.5 text-[11px] font-extrabold text-navy-800 ring-1 ring-gold-300 transition-colors hover:bg-gold-200 active:scale-[0.98] disabled:opacity-50"
								>
									{#if confirming === event.id}
										Confirming…
									{:else if event.issueFamily === 'streetlight'}
										🔦 This light is still out
									{:else}
										⚡ My power is out too
									{/if}
								</button>
								{#if confirmError?.id === event.id}
									<p class="mt-1 text-[11px] font-semibold text-red-600">{confirmError.message}</p>
								{/if}
							{/if}
						</li>
					{/each}
				</ul>
			{/if}

			<!-- Share the map -->
			<div class="border-t border-slate-100 px-4 py-3">
				<h2 class="mb-2 text-[11px] font-extrabold tracking-wider text-slate-400 uppercase">
					Spread the word
				</h2>
				<ShareButtons text={mapShareText} compact />
			</div>

			<!-- Legend -->
			<details class="group border-t border-slate-100 px-4 py-3 open:pb-4" open>
				<summary class="flex cursor-pointer items-center justify-between text-[11px] font-extrabold tracking-wider text-slate-400 uppercase select-none">
					Map legend
					<svg
						class="h-3.5 w-3.5 transition-transform group-open:rotate-180"
						fill="none"
						viewBox="0 0 24 24"
						stroke="currentColor"
						stroke-width="2.5"
					>
						<path stroke-linecap="round" stroke-linejoin="round" d="M19 9l-7 7-7-7" />
					</svg>
				</summary>
				<div class="mt-2.5">
					<LegendItems />
				</div>
				<p class="mt-2.5 text-[11px] leading-relaxed text-slate-400">
					Locations are rounded to protect privacy. A cluster becomes “verified” when 3 or more
					different people report the same kind of issue in the same area.
				</p>
			</details>
		</div>

		<!-- Report CTA (desktop; mobile has the floating button) -->
		<div class="hidden border-t border-slate-100 p-3 lg:block">
			<a
				href="/report"
				class="block rounded-xl bg-gold-400 px-4 py-3 text-center text-sm font-extrabold text-navy-900 shadow-sm transition-colors hover:bg-gold-300"
			>
				<span class="lw-bolt" aria-hidden="true">⚡</span> Report an issue — 30 seconds
			</a>
		</div>
	</aside>
</div>
