<script lang="ts">
	import DemoBadge from '$lib/components/DemoBadge.svelte';
	import Seo from '$lib/components/Seo.svelte';
	import { eventStatusMeta } from '$lib/constants';
	import { timeAgo } from '$lib/format';
	import { areaPath } from '$lib/slug';

	let { data } = $props();

	let query = $state('');

	const allAreas = $derived(
		data.islands.flatMap((group) => group.areas.map((a) => ({ ...a, island: group.island })))
	);

	// "Live" = the outage is happening or forming; late lifecycle stages stay
	// as quiet badges in the directory rather than shouting up top.
	const liveAreas = $derived(
		allAreas
			.filter((a) => a.status === 'active' || a.status === 'monitoring')
			.sort((a, b) => {
				if (a.status !== b.status) return a.status === 'active' ? -1 : 1;
				return b.reporters - a.reporters;
			})
	);

	const results = $derived.by(() => {
		const q = query.trim().toLowerCase();
		if (!q) return null;
		return allAreas.filter(
			(a) => a.area.toLowerCase().includes(q) || a.island.toLowerCase().includes(q)
		);
	});
</script>

<Seo
	title="Power outages by area — The Bahamas | LightWatch242"
	description="Check the live outage status of your neighbourhood: every area of New Providence and the Family Islands with community-reported power outages and streetlight issues."
/>

{#snippet statusBadge(
	status: 'active' | 'monitoring' | 'possibly_restored' | 'resolved',
	reporters: number
)}
	{@const meta = eventStatusMeta(status, reporters)}
	<span
		class="flex shrink-0 items-center gap-1.5 text-[11px] font-bold whitespace-nowrap"
		style="color:{meta.color}"
	>
		<span class="relative flex h-2 w-2">
			{#if status === 'active'}
				<span
					class="absolute h-full w-full animate-ping rounded-full opacity-60"
					style="background:{meta.color}"
				></span>
			{/if}
			<span class="relative h-2 w-2 rounded-full" style="background:{meta.color}"></span>
		</span>
		{meta.label}
	</span>
{/snippet}

{#snippet areaRow(link: { area: string; island: string; status: string | null; reporters: number })}
	<a
		href={areaPath(link.island, link.area)}
		class="group flex items-center justify-between gap-3 px-4 py-3 transition-colors hover:bg-navy-50/60"
	>
		<span class="truncate text-sm font-semibold text-navy-800">{link.area}</span>
		<span class="flex shrink-0 items-center gap-2">
			{#if link.status && link.status !== 'expired'}
				{@render statusBadge(link.status as 'active' | 'monitoring' | 'possibly_restored' | 'resolved', link.reporters)}
			{/if}
			<svg
				class="h-4 w-4 text-slate-300 transition-transform group-hover:translate-x-0.5 group-hover:text-navy-400"
				fill="none"
				viewBox="0 0 24 24"
				stroke="currentColor"
				stroke-width="2.5"
			>
				<path stroke-linecap="round" stroke-linejoin="round" d="M9 5l7 7-7 7" />
			</svg>
		</span>
	</a>
{/snippet}

<div class="mx-auto max-w-2xl px-4 py-6">
	<div class="flex items-start justify-between gap-3">
		<div>
			<h1 class="text-2xl font-extrabold tracking-tight text-navy-800">Outages by area</h1>
			<p class="mt-1 text-sm leading-relaxed text-slate-500">
				Every neighbourhood has its own live status page — find yours and bookmark it.
			</p>
		</div>
		<DemoBadge mode={data.mode} />
	</div>

	<!-- Search — the fastest path on a long list -->
	<div class="sticky top-14 z-10 -mx-4 mt-4 bg-slate-50/95 px-4 py-2 backdrop-blur">
		<label class="relative block">
			<svg
				class="pointer-events-none absolute top-1/2 left-3.5 h-4.5 w-4.5 -translate-y-1/2 text-slate-400"
				fill="none"
				viewBox="0 0 24 24"
				stroke="currentColor"
				stroke-width="2"
			>
				<path
					stroke-linecap="round"
					stroke-linejoin="round"
					d="M21 21l-4.35-4.35M17 10.5a6.5 6.5 0 11-13 0 6.5 6.5 0 0113 0z"
				/>
			</svg>
			<input
				type="search"
				bind:value={query}
				placeholder="Search your area — e.g. Pinewood"
				aria-label="Search areas"
				class="w-full rounded-2xl border-slate-200 bg-white py-3 pl-10 text-sm shadow-sm placeholder:text-slate-400 focus:border-gold-400 focus:ring-gold-400"
			/>
		</label>
	</div>

	{#if results}
		<!-- Search results -->
		<div class="mt-3 overflow-hidden rounded-2xl bg-white shadow-sm ring-1 ring-slate-100">
			{#if results.length === 0}
				<div class="px-4 py-8 text-center">
					<p class="text-sm font-semibold text-navy-800">No area matching “{query.trim()}” yet</p>
					<p class="mt-1 text-xs text-slate-500">
						Its page is created automatically with the first report.
					</p>
					<a
						href="/report"
						class="mt-3 inline-block rounded-xl bg-gold-400 px-4 py-2 text-sm font-extrabold text-navy-900 hover:bg-gold-300"
					>
						⚡ File the first report
					</a>
				</div>
			{:else}
				<ul class="divide-y divide-slate-100">
					{#each results as link (link.island + link.area)}
						<li>
							<a
								href={areaPath(link.island, link.area)}
								class="group flex items-center justify-between gap-3 px-4 py-3 transition-colors hover:bg-navy-50/60"
							>
								<span class="min-w-0">
									<span class="block truncate text-sm font-semibold text-navy-800">{link.area}</span>
									<span class="block text-[11px] text-slate-400">{link.island}</span>
								</span>
								<span class="flex shrink-0 items-center gap-2">
									{#if link.status && link.status !== 'expired'}
										{@render statusBadge(link.status as 'active' | 'monitoring' | 'possibly_restored' | 'resolved', link.reporters)}
									{/if}
									<svg class="h-4 w-4 text-slate-300" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2.5">
										<path stroke-linecap="round" stroke-linejoin="round" d="M9 5l7 7-7 7" />
									</svg>
								</span>
							</a>
						</li>
					{/each}
				</ul>
			{/if}
		</div>
	{:else}
		<!-- Live now -->
		{#if liveAreas.length > 0}
			<div class="mt-4 flex items-center justify-between">
				<h2 class="text-[11px] font-extrabold tracking-wider text-slate-400 uppercase">
					Live right now
				</h2>
				<span class="flex items-center gap-1.5 text-[10px] font-bold text-emerald-600">
					<span class="relative flex h-1.5 w-1.5">
						<span class="absolute h-full w-full animate-ping rounded-full bg-emerald-400 opacity-75"></span>
						<span class="relative h-1.5 w-1.5 rounded-full bg-emerald-500"></span>
					</span>
					LIVE
				</span>
			</div>
			<div class="mt-2 space-y-2">
				{#each liveAreas as link (link.island + link.area)}
					{@const meta = eventStatusMeta(link.status!, link.reporters)}
					<a
						href={areaPath(link.island, link.area)}
						class="flex items-center justify-between gap-3 rounded-2xl border-l-4 bg-white px-4 py-3.5 shadow-sm ring-1 ring-slate-100 transition-shadow hover:shadow-md"
						style="border-color:{meta.color}"
					>
						<span class="min-w-0">
							<span class="block truncate text-[15px] font-extrabold text-navy-800">{link.area}</span>
							<span class="mt-0.5 block text-xs text-slate-500">
								{link.island}
								{#if link.reporters > 0}
									· {link.reporters} reporter{link.reporters === 1 ? '' : 's'}
								{/if}
								{#if link.lastReportedAt}
									· {timeAgo(link.lastReportedAt)}
								{/if}
							</span>
						</span>
						<span
							class="shrink-0 rounded-full px-2.5 py-1 text-[10px] font-bold text-white"
							style="background:{meta.color}"
						>
							{meta.label}
						</span>
					</a>
				{/each}
			</div>
		{:else if !data.live}
			<!-- Data unreachable: an empty directory must not claim "all quiet". -->
			<div class="mt-4 flex items-center gap-3 rounded-2xl bg-amber-50 px-4 py-3 ring-1 ring-amber-200">
				<span class="text-lg">⚠️</span>
				<p class="text-sm font-semibold text-amber-900">
					Live status unavailable right now — this doesn't mean there are no outages. The area
					pages below still work.
				</p>
			</div>
		{:else}
			<div class="mt-4 flex items-center gap-3 rounded-2xl bg-emerald-50 px-4 py-3 ring-1 ring-emerald-100">
				<span class="text-lg">✅</span>
				<p class="text-sm font-semibold text-emerald-800">
					All quiet — no live outage activity right now.
				</p>
			</div>
		{/if}

		<!-- Directory -->
		{#each data.islands as group (group.island)}
			{@const liveCount = group.areas.filter((a) => a.status === 'active' || a.status === 'monitoring').length}
			<div class="mt-5">
				<div class="flex items-baseline justify-between px-1 pb-1.5">
					<h2 class="text-[11px] font-extrabold tracking-wider text-slate-400 uppercase">
						{group.island}
					</h2>
					<span class="text-[11px] font-semibold {liveCount > 0 ? 'text-gold-600' : 'text-slate-400'}">
						{liveCount > 0
							? `${liveCount} live`
							: `${group.areas.length} area${group.areas.length === 1 ? '' : 's'}`}
					</span>
				</div>
				<div class="overflow-hidden rounded-2xl bg-white shadow-sm ring-1 ring-slate-100">
					<ul class="divide-y divide-slate-100">
						{#each group.areas as link (link.area)}
							<li>{@render areaRow({ ...link, island: group.island })}</li>
						{/each}
					</ul>
				</div>
			</div>
		{/each}

		<div class="mt-6 rounded-2xl bg-navy-800 px-5 py-4 text-center">
			<p class="text-sm font-bold text-white">Don't see your area?</p>
			<p class="mt-0.5 text-xs text-navy-200">
				Its page is created automatically the moment the first report is filed.
			</p>
			<a
				href="/report"
				class="mt-3 inline-block rounded-xl bg-gold-400 px-5 py-2.5 text-sm font-extrabold text-navy-900 hover:bg-gold-300"
			>
				⚡ Report an issue
			</a>
		</div>
	{/if}
</div>
