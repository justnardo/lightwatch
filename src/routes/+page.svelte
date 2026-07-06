<script lang="ts">
	import { browser } from '$app/environment';
	import DemoBadge from '$lib/components/DemoBadge.svelte';
	import Map from '$lib/components/Map.svelte';
	import { EVENT_STATUS_META } from '$lib/constants';
	import { timeAgo } from '$lib/format';
	import type { OutageEvent, PublicReport } from '$lib/types';

	let { data } = $props();

	// Intentional: hydrate once from the server load, then live-poll takes over.
	// svelte-ignore state_referenced_locally
	let reports = $state<PublicReport[]>(data.reports);
	// svelte-ignore state_referenced_locally
	let events = $state<OutageEvent[]>(data.events);
	let filter = $state<'all' | 'power_loss' | 'streetlight'>('all');

	const activeEvents = $derived(
		events.filter((e) => e.status === 'active' || e.status === 'monitoring')
	);
	const verifiedCount = $derived(events.filter((e) => e.status === 'active').length);
	const last24h = $derived(
		reports.filter((r) => Date.now() - new Date(r.createdAt).getTime() < 24 * 3600_000).length
	);
	const areasAffected = $derived(new Set(activeEvents.map((e) => `${e.island}|${e.area}`)).size);

	// Keep the map live: refetch every 30 s.
	$effect(() => {
		if (!browser) return;
		const interval = setInterval(async () => {
			try {
				const res = await fetch('/api/reports');
				if (!res.ok) return;
				const body = await res.json();
				if (body.ok) {
					reports = body.reports;
					events = body.events;
				}
			} catch {
				// offline — keep showing the last data we had
			}
		}, 30_000);
		return () => clearInterval(interval);
	});

	const filters = [
		{ key: 'all', label: 'All issues' },
		{ key: 'power_loss', label: '⚡ Power' },
		{ key: 'streetlight', label: '🌃 Streetlights' }
	] as const;
</script>

<svelte:head>
	<title>LightWatch.bs — Live community outage map for The Bahamas</title>
</svelte:head>

<div class="flex h-[calc(100dvh-6.5rem)] min-h-[480px] flex-col lg:flex-row">
	<!-- Sidebar -->
	<aside
		class="order-2 flex w-full flex-col border-t border-slate-200 bg-white lg:order-1 lg:w-80 lg:border-t-0 lg:border-r"
	>
		<div class="border-b border-slate-100 p-4">
			<div class="flex items-center justify-between gap-2">
				<h1 class="text-base font-extrabold text-navy-700">Live Community Map</h1>
				<DemoBadge mode={data.mode} />
			</div>
			<div class="mt-3 grid grid-cols-3 gap-2 text-center">
				<div class="rounded-xl bg-gold-50 px-2 py-2.5 ring-1 ring-gold-200">
					<div class="text-xl font-extrabold text-gold-600">{verifiedCount}</div>
					<div class="text-[10px] font-semibold tracking-wide text-gold-700 uppercase">
						Verified outages
					</div>
				</div>
				<div class="rounded-xl bg-navy-50 px-2 py-2.5 ring-1 ring-navy-100">
					<div class="text-xl font-extrabold text-navy-700">{last24h}</div>
					<div class="text-[10px] font-semibold tracking-wide text-navy-600 uppercase">
						Reports · 24h
					</div>
				</div>
				<div class="rounded-xl bg-sky-50 px-2 py-2.5 ring-1 ring-sky-200">
					<div class="text-xl font-extrabold text-sky-700">{areasAffected}</div>
					<div class="text-[10px] font-semibold tracking-wide text-sky-700 uppercase">
						Areas affected
					</div>
				</div>
			</div>
			<div class="mt-3 flex gap-1.5">
				{#each filters as f (f.key)}
					<button
						class="rounded-full px-3 py-1 text-xs font-semibold transition-colors {filter === f.key
							? 'bg-navy-700 text-white'
							: 'bg-slate-100 text-slate-600 hover:bg-slate-200'}"
						onclick={() => (filter = f.key)}
					>
						{f.label}
					</button>
				{/each}
			</div>
		</div>

		<div class="min-h-0 flex-1 overflow-y-auto">
			<h2 class="px-4 pt-3 pb-1 text-[11px] font-bold tracking-wider text-slate-400 uppercase">
				Active areas
			</h2>
			{#if activeEvents.length === 0}
				<p class="px-4 py-6 text-center text-sm text-slate-400">
					No active outage clusters right now. 🎉
				</p>
			{:else}
				<ul>
					{#each activeEvents as event (event.id)}
						{@const meta = EVENT_STATUS_META[event.status]}
						<li class="border-b border-slate-50 px-4 py-2.5">
							<div class="flex items-center justify-between gap-2">
								<span class="text-sm font-bold text-navy-800">{event.area}</span>
								<span
									class="rounded-full px-2 py-0.5 text-[10px] font-bold text-white"
									style="background:{meta.color}"
								>
									{meta.label}
								</span>
							</div>
							<div class="mt-0.5 text-xs text-slate-500">
								{event.island} · {event.uniqueReporterCount}
								reporter{event.uniqueReporterCount === 1 ? '' : 's'} · {timeAgo(
									event.lastReportedAt
								)}
							</div>
						</li>
					{/each}
				</ul>
			{/if}

			<div class="p-4">
				<h2 class="pb-1.5 text-[11px] font-bold tracking-wider text-slate-400 uppercase">Legend</h2>
				<ul class="space-y-1.5 text-xs text-slate-600">
					<li class="flex items-center gap-2">
						<span class="inline-block h-4 w-4 rounded-full border-2 border-white bg-gold-400 shadow"
						></span>
						Verified outage cluster (3+ reporters) — pulses live
					</li>
					<li class="flex items-center gap-2">
						<span
							class="inline-block h-3.5 w-3.5 rounded-full border-2 border-white shadow"
							style="background:#29abe2"
						></span>
						Streetlight cluster / multiple reports
					</li>
					<li class="flex items-center gap-2">
						<span
							class="inline-block h-2.5 w-2.5 rounded-full border border-white shadow"
							style="background:#f5a800"
						></span>
						Single report (location approximate)
					</li>
					<li class="flex items-center gap-2">
						<span
							class="inline-block h-3.5 w-3.5 rounded-full border-2 border-white shadow"
							style="background:#16a34a"
						></span>
						Resolved
					</li>
				</ul>
				<p class="mt-3 text-[11px] leading-relaxed text-slate-400">
					Locations are rounded to protect privacy. A cluster becomes “verified” when 3 or more
					different people report the same kind of issue in the same area.
				</p>
			</div>
		</div>

		<div class="border-t border-slate-100 p-3 lg:block">
			<a
				href="/report"
				class="block rounded-xl bg-gold-400 px-4 py-3 text-center text-sm font-extrabold text-navy-900 shadow-sm transition-colors hover:bg-gold-300"
			>
				⚡ Report an issue — 30 seconds
			</a>
		</div>
	</aside>

	<!-- Map -->
	<div class="order-1 min-h-[320px] flex-1 lg:order-2">
		<Map {reports} {events} {filter} />
	</div>
</div>
