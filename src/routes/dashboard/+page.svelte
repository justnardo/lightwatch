<script lang="ts">
	import { browser } from '$app/environment';
	import DemoBadge from '$lib/components/DemoBadge.svelte';
	import Seo from '$lib/components/Seo.svelte';
	import IssueIcon from '$lib/components/IssueIcon.svelte';
	import { eventStatusMeta, ISSUE_TYPES, REPORT_STATUS_META } from '$lib/constants';
	import { timeAgo } from '$lib/format';
	import { FAMILY_ICON_COLOR } from '$lib/icons';
	import type { AreaStat, IssueType, OutageEvent, PublicReport } from '$lib/types';

	let { data } = $props();

	// Hydrate from the server load, then live-poll takes over.
	// svelte-ignore state_referenced_locally
	let reports = $state<PublicReport[]>(data.reports);
	// svelte-ignore state_referenced_locally
	let events = $state<OutageEvent[]>(data.events);
	// svelte-ignore state_referenced_locally
	let areaStats = $state<AreaStat[]>(data.areaStats);
	let lastUpdated = $state(new Date());
	// False when the data on screen is a fallback or the poll stopped reaching
	// us — every "nothing here" state below is gated on this, so a database
	// blip can't read as a quiet grid.
	// svelte-ignore state_referenced_locally
	let live = $state<boolean>(data.live !== false);
	const unavailable = $derived(!live && reports.length === 0 && events.length === 0);

	// Live updates: refetch every 30 s, same as the map.
	$effect(() => {
		if (!browser) return;
		const interval = setInterval(async () => {
			try {
				const res = await fetch('/api/reports');
				const body = res.ok ? await res.json().catch(() => null) : null;
				if (!body?.ok) {
					// Degraded (503) or unparseable — keep the data we have, marked stale.
					live = false;
					return;
				}
				reports = body.reports;
				events = body.events;
				areaStats = body.areaStats;
				live = true;
				lastUpdated = new Date();
			} catch {
				// offline — keep the data we have
				live = false;
			}
		}, 30_000);
		return () => clearInterval(interval);
	});

	const activeEvents = $derived(
		events.filter((e) => e.status === 'active' || e.status === 'monitoring')
	);
	const verifiedCount = $derived(events.filter((e) => e.status === 'active').length);
	const last24h = $derived(
		reports.filter((r) => Date.now() - new Date(r.createdAt).getTime() < 24 * 3600_000).length
	);
	const resolvedVisible = $derived(reports.filter((r) => r.status === 'resolved').length);
	const areasAffected = $derived(new Set(activeEvents.map((e) => `${e.island}|${e.area}`)).size);

	const typeCounts = $derived.by(() => {
		const counts = new Map<IssueType, number>();
		for (const r of reports) counts.set(r.issueType, (counts.get(r.issueType) ?? 0) + 1);
		const max = Math.max(1, ...counts.values());
		return (Object.keys(ISSUE_TYPES) as IssueType[])
			.map((t) => ({ type: t, count: counts.get(t) ?? 0, pct: ((counts.get(t) ?? 0) / max) * 100 }))
			.sort((a, b) => b.count - a.count);
	});

	const maxAreaReports = $derived(Math.max(1, ...areaStats.map((s) => s.totalReports)));
	const recentReports = $derived(reports.slice(0, 12));

	const stats = $derived([
		{ label: 'Verified outages', value: verifiedCount, tone: 'gold' },
		{ label: 'Reports · 24h', value: last24h, tone: 'navy' },
		{ label: 'Areas affected', value: areasAffected, tone: 'sky' },
		{ label: 'Recently restored', value: resolvedVisible, tone: 'green' }
	]);

	const toneClasses: Record<string, string> = {
		gold: 'from-gold-400 to-gold-500 text-navy-900',
		navy: 'from-navy-600 to-navy-800 text-white',
		sky: 'from-sky-500 to-sky-700 text-white',
		green: 'from-emerald-500 to-emerald-700 text-white'
	};
</script>

<Seo
	title="Community dashboard — LightWatch242"
	description="Live statistics for community-reported power outages across The Bahamas: verified clusters, reports over time, and the areas most affected right now."
/>

<div class="mx-auto max-w-6xl px-4 py-6">
	<div class="flex flex-wrap items-end justify-between gap-2">
		<div>
			<h1 class="text-2xl font-extrabold text-navy-800">Community dashboard</h1>
			<p class="mt-1 text-sm text-slate-500">
				How the grid is doing, by the numbers — powered by community reports.
			</p>
		</div>
		<div class="flex items-center gap-2">
			{#if live}
				<span class="flex items-center gap-1.5 rounded-full bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-500 ring-1 ring-slate-200">
					<span class="relative flex h-2 w-2">
						<span class="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-75"></span>
						<span class="relative inline-flex h-2 w-2 rounded-full bg-emerald-500"></span>
					</span>
					Live · updated {timeAgo(lastUpdated.toISOString())}
				</span>
			{:else}
				<span class="flex items-center gap-1.5 rounded-full bg-amber-50 px-2.5 py-1 text-[11px] font-bold text-amber-900 ring-1 ring-amber-200">
					<span class="h-2 w-2 rounded-full bg-amber-500"></span>
					Not updating
				</span>
			{/if}
			<DemoBadge mode={data.mode} />
		</div>
	</div>

	{#if unavailable}
		<div class="mt-4 rounded-2xl bg-amber-50 px-4 py-3 ring-1 ring-amber-200">
			<p class="text-sm font-semibold text-amber-900">
				⚠️ We can't reach the outage database right now, so these numbers are unavailable —
				<b>this does not mean there are no outages</b>.
			</p>
		</div>
	{/if}

	<!-- Stat cards -->
	<div class="mt-5 grid grid-cols-2 gap-3 lg:grid-cols-4">
		{#each stats as stat (stat.label)}
			<div class="rounded-2xl bg-gradient-to-br {toneClasses[stat.tone]} p-4 shadow-sm">
				<!-- "—" over a confident 0 when there's no data behind the number. -->
				<div class="text-3xl font-black tabular-nums">{unavailable ? '—' : stat.value}</div>
				<div class="mt-0.5 text-[11px] font-bold tracking-wider uppercase opacity-80">
					{stat.label}
				</div>
			</div>
		{/each}
	</div>

	<div class="mt-6 grid gap-5 lg:grid-cols-5">
		<!-- Left column -->
		<div class="space-y-5 lg:col-span-3">
			<!-- Most affected areas -->
			<section class="rounded-2xl bg-white p-5 shadow-sm ring-1 ring-slate-100">
				<h2 class="text-sm font-extrabold tracking-wide text-navy-700 uppercase">
					Most affected areas
				</h2>
				{#if areaStats.length === 0 && !live}
					<p class="mt-4 text-sm font-semibold text-amber-700">⚠️ Can't load this right now.</p>
				{:else if areaStats.length === 0}
					<p class="mt-4 text-sm text-slate-400">No reports yet.</p>
				{:else}
					<ul class="mt-4 space-y-3">
						{#each areaStats.slice(0, 8) as stat (stat.island + stat.area)}
							<li>
								<div class="flex items-baseline justify-between gap-2 text-sm">
									<span class="font-bold text-navy-800">
										{stat.area}
										<span class="ml-1 text-[11px] font-normal text-slate-400">{stat.island}</span>
									</span>
									<span class="text-xs text-slate-500">
										<b class="text-navy-700">{stat.totalReports}</b> total
										{#if stat.activeReports > 0}
											· <b class="text-gold-600">{stat.activeReports} active</b>
										{/if}
									</span>
								</div>
								<div class="mt-1.5 flex h-2.5 overflow-hidden rounded-full bg-slate-100">
									<div
										class="h-full bg-gold-400"
										style="width:{(stat.activeReports / maxAreaReports) * 100}%"
									></div>
									<div
										class="h-full bg-navy-200"
										style="width:{((stat.totalReports - stat.activeReports) / maxAreaReports) * 100}%"
									></div>
								</div>
							</li>
						{/each}
					</ul>
					<div class="mt-3 flex gap-4 text-[11px] text-slate-400">
						<span class="flex items-center gap-1.5">
							<span class="h-2 w-2 rounded-full bg-gold-400"></span> Active now
						</span>
						<span class="flex items-center gap-1.5">
							<span class="h-2 w-2 rounded-full bg-navy-200"></span> Earlier reports
						</span>
					</div>
				{/if}
			</section>

			<!-- Reports by type -->
			<section class="rounded-2xl bg-white p-5 shadow-sm ring-1 ring-slate-100">
				<h2 class="text-sm font-extrabold tracking-wide text-navy-700 uppercase">Reports by type</h2>
				<ul class="mt-4 space-y-3.5">
					{#each typeCounts as row (row.type)}
						<li class="flex items-center gap-3">
							<span
								class="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-slate-50 text-lg ring-1 ring-slate-100"
								style="color:{FAMILY_ICON_COLOR[ISSUE_TYPES[row.type].family]}"
							>
								<IssueIcon type={row.type} />
							</span>
							<div class="min-w-0 flex-1">
								<div class="flex items-baseline justify-between text-sm">
									<span class="font-semibold text-slate-700">{ISSUE_TYPES[row.type].label}</span>
									<span class="font-bold text-navy-700 tabular-nums">{row.count}</span>
								</div>
								<div class="mt-1 h-1.5 overflow-hidden rounded-full bg-slate-100">
									<div
										class="h-full rounded-full"
										style="width:{row.pct}%;background:{FAMILY_ICON_COLOR[
											ISSUE_TYPES[row.type].family
										]}"
									></div>
								</div>
							</div>
						</li>
					{/each}
				</ul>
			</section>
		</div>

		<!-- Right column -->
		<div class="space-y-5 lg:col-span-2">
			<!-- Open clusters -->
			<section class="rounded-2xl bg-white p-5 shadow-sm ring-1 ring-slate-100">
				<h2 class="text-sm font-extrabold tracking-wide text-navy-700 uppercase">Open clusters</h2>
				{#if activeEvents.length === 0 && !live}
					<p class="mt-3 text-sm font-semibold text-amber-700">
						⚠️ Can't load current clusters — this doesn't mean the power is on.
					</p>
				{:else if activeEvents.length === 0}
					<p class="mt-3 text-sm text-slate-400">No open clusters. 🎉</p>
				{:else}
					<ul class="mt-3 space-y-2">
						{#each activeEvents as event (event.id)}
							{@const meta = eventStatusMeta(event.status, event.uniqueReporterCount)}
							<li class="flex items-center justify-between gap-2 rounded-xl bg-slate-50 px-3 py-2.5">
								<div class="min-w-0">
									<div class="truncate text-sm font-bold text-navy-800">{event.area}</div>
									<div class="text-[11px] text-slate-400">
										{event.uniqueReporterCount} reporter{event.uniqueReporterCount === 1 ? '' : 's'}
										· {timeAgo(event.lastReportedAt)}
									</div>
								</div>
								<span
									class="shrink-0 rounded-full px-2 py-0.5 text-[10px] font-bold text-white"
									style="background:{meta.color}"
								>
									{meta.label}
								</span>
							</li>
						{/each}
					</ul>
				{/if}
			</section>

			<!-- Live activity feed -->
			<section class="rounded-2xl bg-white p-5 shadow-sm ring-1 ring-slate-100">
				<h2 class="text-sm font-extrabold tracking-wide text-navy-700 uppercase">Latest reports</h2>
				<ul class="mt-2 divide-y divide-slate-50">
					{#each recentReports as report (report.id)}
						{@const meta = REPORT_STATUS_META[report.status]}
						<li class="flex items-start gap-2.5 py-2.5">
							<span
								class="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-slate-50 text-sm ring-1 ring-slate-100"
								style="color:{FAMILY_ICON_COLOR[report.issueFamily]}"
							>
								<IssueIcon type={report.issueType} />
							</span>
							<div class="min-w-0 flex-1">
								<div class="truncate text-[13px] font-semibold text-navy-800">
									{ISSUE_TYPES[report.issueType].label}
									<span class="font-normal text-slate-500">· {report.area}</span>
								</div>
								<div class="mt-0.5 flex items-center gap-1.5 text-[11px] text-slate-400">
									{timeAgo(report.createdAt)}
									<span
										class="rounded-full px-1.5 py-px text-[9px] font-bold text-white"
										style="background:{meta.color}"
									>
										{meta.label}
									</span>
								</div>
							</div>
						</li>
					{/each}
				</ul>
			</section>
		</div>
	</div>

	<p class="mt-6 text-center text-xs text-slate-400">
		Updates automatically every 30 seconds. Numbers reflect community submissions, not official
		utility data. <a href="/report" class="font-semibold text-navy-600 underline">Add your report</a>
		to improve coverage.
	</p>
</div>
