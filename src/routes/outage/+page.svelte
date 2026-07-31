<script lang="ts">
	import DemoBadge from '$lib/components/DemoBadge.svelte';
	import Seo from '$lib/components/Seo.svelte';
	import { EVENT_STATUS_META } from '$lib/constants';
	import { areaPath } from '$lib/slug';

	let { data } = $props();

	const liveCount = $derived(
		data.islands.reduce(
			(n, i) => n + i.areas.filter((a) => a.status === 'active' || a.status === 'monitoring').length,
			0
		)
	);
</script>

<Seo
	title="Power outages by area — The Bahamas | LightWatch242"
	description="Check the live outage status of your neighbourhood: every area of New Providence and the Family Islands with community-reported power outages and streetlight issues."
/>

<div class="mx-auto max-w-3xl px-4 py-6">
	<div class="flex items-start justify-between gap-3">
		<div>
			<h1 class="text-2xl font-extrabold text-navy-800">Outages by area</h1>
			<p class="mt-1 text-sm text-slate-500">
				{liveCount > 0
					? `${liveCount} ${liveCount === 1 ? 'area has' : 'areas have'} live outage activity right now.`
					: 'No live outage activity right now.'}
				Pick your area for its live status page — bookmark it, share it, google it next time the
				lights go out.
			</p>
		</div>
		<DemoBadge mode={data.mode} />
	</div>

	{#each data.islands as group (group.island)}
		<h2 class="mt-6 mb-2 text-sm font-extrabold tracking-wide text-navy-700 uppercase">
			{group.island}
		</h2>
		<div class="flex flex-wrap gap-1.5">
			{#each group.areas as link (link.area)}
				<a
					href={areaPath(group.island, link.area)}
					class="flex items-center gap-1.5 rounded-full bg-white px-3 py-1.5 text-xs font-semibold text-navy-800 ring-1 ring-slate-200 transition-colors hover:bg-navy-50 hover:ring-navy-200"
				>
					{#if link.status}
						<span
							class="h-2 w-2 shrink-0 rounded-full"
							style="background:{EVENT_STATUS_META[link.status].color}"
							title={EVENT_STATUS_META[link.status].label}
						></span>
					{/if}
					{link.area}
				</a>
			{/each}
		</div>
	{/each}

	<p class="mt-8 text-center text-xs text-slate-400">
		Don't see your area? <a href="/report" class="font-bold text-navy-700 underline">File the first report</a>
		and its page is created automatically.
	</p>
</div>
