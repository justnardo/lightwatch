<script lang="ts">
	import DemoBadge from '$lib/components/DemoBadge.svelte';
	import { EVENT_STATUS_META, ISSUE_TYPES, REPORT_STATUS_META } from '$lib/constants';
	import { timeAgo } from '$lib/format';
	import type { IssueType } from '$lib/types';

	let { data } = $props();

	const typeCounts = $derived.by(() => {
		const counts = new Map<IssueType, number>();
		for (const r of data.reports) {
			counts.set(r.issueType, (counts.get(r.issueType) ?? 0) + 1);
		}
		const max = Math.max(1, ...counts.values());
		return (Object.keys(ISSUE_TYPES) as IssueType[])
			.map((t) => ({ type: t, count: counts.get(t) ?? 0, pct: ((counts.get(t) ?? 0) / max) * 100 }))
			.sort((a, b) => b.count - a.count);
	});

	const recentReports = $derived(data.reports.slice(0, 15));
	const openEvents = $derived(
		data.events.filter((e) => e.status !== 'resolved' && e.status !== 'expired')
	);
</script>

<svelte:head>
	<title>Community dashboard — LightWatch242</title>
</svelte:head>

<div class="mx-auto max-w-6xl px-4 py-6">
	<div class="flex flex-wrap items-center justify-between gap-2">
		<div>
			<h1 class="text-2xl font-extrabold text-navy-800">Community dashboard</h1>
			<p class="mt-1 text-sm text-slate-500">
				How the grid is doing, by the numbers — powered by community reports.
			</p>
		</div>
		<DemoBadge mode={data.mode} />
	</div>

	<div class="mt-6 grid gap-6 lg:grid-cols-3">
		<!-- Most affected areas -->
		<section class="rounded-2xl bg-white p-5 shadow-sm ring-1 ring-slate-100 lg:col-span-1">
			<h2 class="text-sm font-extrabold tracking-wide text-navy-700 uppercase">
				Most affected areas
			</h2>
			{#if data.areaStats.length === 0}
				<p class="mt-4 text-sm text-slate-400">No reports yet.</p>
			{:else}
				<table class="mt-3 w-full text-sm">
					<thead>
						<tr class="text-left text-[11px] font-bold tracking-wider text-slate-400 uppercase">
							<th class="pb-2">Area</th>
							<th class="pb-2 text-right">Reports</th>
							<th class="pb-2 text-right">Active</th>
						</tr>
					</thead>
					<tbody>
						{#each data.areaStats.slice(0, 10) as stat (stat.island + stat.area)}
							<tr class="border-t border-slate-50">
								<td class="py-2">
									<div class="font-bold text-navy-800">{stat.area}</div>
									<div class="text-[11px] text-slate-400">{stat.island}</div>
								</td>
								<td class="py-2 text-right font-semibold text-slate-600">{stat.totalReports}</td>
								<td class="py-2 text-right">
									{#if stat.activeReports > 0}
										<span class="rounded-full bg-gold-100 px-2 py-0.5 text-xs font-bold text-gold-700">
											{stat.activeReports}
										</span>
									{:else}
										<span class="text-xs text-slate-300">—</span>
									{/if}
								</td>
							</tr>
						{/each}
					</tbody>
				</table>
			{/if}
		</section>

		<!-- Reports by type -->
		<section class="rounded-2xl bg-white p-5 shadow-sm ring-1 ring-slate-100 lg:col-span-1">
			<h2 class="text-sm font-extrabold tracking-wide text-navy-700 uppercase">Reports by type</h2>
			<ul class="mt-4 space-y-3">
				{#each typeCounts as row (row.type)}
					<li>
						<div class="flex items-center justify-between text-sm">
							<span class="font-semibold text-slate-700">
								{ISSUE_TYPES[row.type].icon}
								{ISSUE_TYPES[row.type].label}
							</span>
							<span class="font-bold text-navy-700">{row.count}</span>
						</div>
						<div class="mt-1 h-2 overflow-hidden rounded-full bg-slate-100">
							<div
								class="h-full rounded-full {ISSUE_TYPES[row.type].family === 'streetlight'
									? 'bg-sky-bright'
									: ISSUE_TYPES[row.type].family === 'appliance_damage'
										? 'bg-navy-400'
										: 'bg-gold-400'}"
								style="width:{row.pct}%"
							></div>
						</div>
					</li>
				{/each}
			</ul>

			<h2 class="mt-6 text-sm font-extrabold tracking-wide text-navy-700 uppercase">
				Open clusters
			</h2>
			{#if openEvents.length === 0}
				<p class="mt-3 text-sm text-slate-400">No open clusters. 🎉</p>
			{:else}
				<ul class="mt-3 space-y-2">
					{#each openEvents as event (event.id)}
						{@const meta = EVENT_STATUS_META[event.status]}
						<li class="flex items-center justify-between gap-2 rounded-xl bg-slate-50 px-3 py-2">
							<div>
								<div class="text-sm font-bold text-navy-800">{event.area}</div>
								<div class="text-[11px] text-slate-400">
									{event.reportCount} reports · {event.uniqueReporterCount} reporters ·
									{timeAgo(event.lastReportedAt)}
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

		<!-- Recent activity -->
		<section class="rounded-2xl bg-white p-5 shadow-sm ring-1 ring-slate-100 lg:col-span-1">
			<h2 class="text-sm font-extrabold tracking-wide text-navy-700 uppercase">Recent activity</h2>
			<ul class="mt-3 divide-y divide-slate-50">
				{#each recentReports as report (report.id)}
					{@const meta = REPORT_STATUS_META[report.status]}
					<li class="flex items-start gap-3 py-2.5">
						<span class="mt-0.5 text-lg">{ISSUE_TYPES[report.issueType].icon}</span>
						<div class="min-w-0 flex-1">
							<div class="text-sm font-semibold text-navy-800">
								{ISSUE_TYPES[report.issueType].label}
								<span class="font-normal text-slate-500">in {report.area}</span>
							</div>
							{#if report.description}
								<div class="truncate text-xs text-slate-400 italic">“{report.description}”</div>
							{/if}
							<div class="mt-0.5 flex items-center gap-2 text-[11px] text-slate-400">
								{timeAgo(report.createdAt)}
								<span
									class="rounded-full px-1.5 py-px text-[10px] font-bold text-white"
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

	<p class="mt-6 text-center text-xs text-slate-400">
		Numbers reflect community submissions, not official utility data.
		<a href="/report" class="font-semibold text-navy-600 underline">Add your report</a> to improve coverage.
	</p>
</div>
