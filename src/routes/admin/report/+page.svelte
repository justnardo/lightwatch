<script lang="ts">
	import { timeAgo } from '$lib/format';

	let { data } = $props();
	const stats = $derived(data.stats);
	const analytics = $derived(data.analytics);

	const dayTotal = (d: (typeof stats.daily)[number]) =>
		d.powerLoss + d.streetlight + d.applianceDamage;
	const busiest = $derived(
		[...stats.daily].sort((a, b) => dayTotal(b) - dayTotal(a))[0] ?? null
	);

	function fmtHours(h: number): string {
		if (h < 1) return `${Math.round(h * 60)} min`;
		if (h < 24) return `${h.toFixed(h < 10 ? 1 : 0)} h`;
		return `${(h / 24).toFixed(1)} days`;
	}
	function prettyDate(iso: string): string {
		return new Date(iso + 'T12:00:00Z').toLocaleDateString('en-US', {
			month: 'long',
			day: 'numeric',
			year: 'numeric',
			timeZone: 'UTC'
		});
	}
	const SOURCE_LABEL: Record<string, string> = {
		whatsapp: 'WhatsApp',
		web: 'Web form',
		admin: 'Admin',
		api: 'API'
	};
</script>

<svelte:head>
	<title>Outage report ({stats.periodDays} days) — LightWatch242</title>
	<meta name="robots" content="noindex" />
</svelte:head>

<div class="mx-auto max-w-3xl px-6 py-8 print:max-w-none print:px-2 print:py-2">
	<!-- Toolbar (screen only) -->
	<div class="mb-6 flex flex-wrap items-center justify-between gap-2 print:hidden">
		<a href="/admin" class="text-sm font-bold text-navy-600 hover:underline">← Back to admin</a>
		<div class="flex items-center gap-2">
			{#each [7, 30, 90] as d (d)}
				<a
					href="?days={d}"
					data-sveltekit-reload
					class="rounded-full px-3 py-1.5 text-xs font-bold {stats.periodDays === d
						? 'bg-navy-700 text-white'
						: 'bg-slate-100 text-slate-600 hover:bg-slate-200'}"
				>
					{d} days
				</a>
			{/each}
			<button
				onclick={() => window.print()}
				class="rounded-xl bg-gold-400 px-4 py-1.5 text-sm font-extrabold text-navy-900 hover:bg-gold-300"
			>
				🖨 Print / Save as PDF
			</button>
		</div>
	</div>

	<!-- Branded masthead -->
	<header class="flex items-center justify-between gap-4 border-b-2 border-[#17798b] pb-4">
		<div class="flex items-center gap-3">
			<svg class="h-11 w-11" viewBox="0 0 56 56" role="img" aria-label="First Glance Bahamas">
				<polygon points="4,10 28,28 4,28" fill="#17798b" />
				<polygon points="4,28 28,28 4,46" fill="#f4c01e" />
				<polygon points="52,10 28,28 52,28" fill="#f4c01e" />
				<polygon points="52,28 28,28 52,46" fill="#17798b" />
				<polygon points="4,10 13,10 4,19" fill="#141414" />
				<polygon points="4,46 13,46 4,37" fill="#141414" />
				<polygon points="52,10 43,10 52,19" fill="#141414" />
				<polygon points="52,46 43,46 52,37" fill="#141414" />
			</svg>
			<div class="leading-tight">
				<div class="text-[11px] font-semibold tracking-[0.3em] text-[#17798b] uppercase">
					First <span class="text-[#f4c01e]">G</span>lance
				</div>
				<div class="text-2xl font-black tracking-tight text-[#17798b] uppercase">Bahamas</div>
			</div>
		</div>
		<div class="text-right">
			<div class="text-[11px] font-bold tracking-widest text-slate-400 uppercase">
				Community outage report
			</div>
			<div class="text-sm font-extrabold text-navy-800">
				LightWatch242 · last {stats.periodDays} days
			</div>
			<div class="text-[11px] text-slate-400">
				Generated {new Date(data.generatedAt).toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric', timeZone: 'America/Nassau' })}
			</div>
		</div>
	</header>

	<!-- KPI row -->
	<section class="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-4 print:grid-cols-4" style="break-inside: avoid">
		<div class="rounded-xl bg-slate-50 p-4 ring-1 ring-slate-100">
			<div class="text-2xl font-extrabold text-navy-800 tabular-nums">{stats.totalReports}</div>
			<div class="text-xs font-semibold text-slate-500">community reports</div>
		</div>
		<div class="rounded-xl bg-slate-50 p-4 ring-1 ring-slate-100">
			<div class="text-2xl font-extrabold text-[#b57a00] tabular-nums">{stats.verifiedEvents}</div>
			<div class="text-xs font-semibold text-slate-500">verified outages</div>
		</div>
		<div class="rounded-xl bg-slate-50 p-4 ring-1 ring-slate-100">
			<div class="text-2xl font-extrabold text-navy-800 tabular-nums">{stats.areasAffected}</div>
			<div class="text-xs font-semibold text-slate-500">areas affected</div>
		</div>
		<div class="rounded-xl bg-slate-50 p-4 ring-1 ring-slate-100">
			<div class="text-2xl font-extrabold text-navy-800 tabular-nums">
				{stats.medianOutageHours === null ? '—' : `~${fmtHours(stats.medianOutageHours)}`}
			</div>
			<div class="text-xs font-semibold text-slate-500">median verified outage</div>
		</div>
	</section>

	{#if busiest && dayTotal(busiest) > 0}
		<p class="mt-4 text-sm leading-relaxed text-slate-600">
			The busiest day was <b class="text-navy-800">{prettyDate(busiest.date)}</b> with
			<b class="text-navy-800">{dayTotal(busiest)}</b> reports. Reports arrived via
			{#each analytics.bySource as s, i (s.source)}{i > 0 ? ', ' : ''}<b class="text-navy-800">{SOURCE_LABEL[s.source] ?? s.source}</b> ({s.count}){/each}.
			{analytics.followers} {analytics.followers === 1 ? 'resident follows' : 'residents follow'}
			an area for WhatsApp updates; {analytics.alertsSent}
			{analytics.alertsSent === 1 ? 'alert was' : 'alerts were'} delivered in the period.
		</p>
	{/if}

	<!-- Most affected areas -->
	<section class="mt-6" style="break-inside: avoid">
		<h2 class="text-sm font-extrabold tracking-wide text-[#0e5b6a] uppercase">
			Most affected areas
		</h2>
		<table class="mt-2 w-full text-sm">
			<thead>
				<tr class="border-b border-slate-200 text-left text-[11px] font-bold text-slate-400 uppercase">
					<th class="py-1.5 pr-3">#</th>
					<th class="py-1.5 pr-3">Area</th>
					<th class="py-1.5 pr-3 text-right">Reports</th>
					<th class="py-1.5 pr-3 text-right">Verified outages</th>
					<th class="py-1.5 text-right">Last report</th>
				</tr>
			</thead>
			<tbody class="tabular-nums">
				{#each stats.topAreas as a, i (a.island + a.area)}
					<tr class="border-b border-slate-100">
						<td class="py-1.5 pr-3 text-slate-400">{i + 1}</td>
						<td class="py-1.5 pr-3">
							<b class="text-navy-800">{a.area}</b>
							<span class="text-slate-400"> · {a.island}</span>
						</td>
						<td class="py-1.5 pr-3 text-right font-bold">{a.reports}</td>
						<td class="py-1.5 pr-3 text-right">{a.verifiedEvents || '—'}</td>
						<td class="py-1.5 text-right text-slate-500">{timeAgo(a.lastReportAt)}</td>
					</tr>
				{/each}
			</tbody>
		</table>
	</section>

	<!-- Daily numbers -->
	<section class="mt-6" style="break-inside: avoid">
		<h2 class="text-sm font-extrabold tracking-wide text-[#0e5b6a] uppercase">Reports per day</h2>
		<table class="mt-2 w-full text-xs">
			<thead>
				<tr class="border-b border-slate-200 text-left text-[11px] font-bold text-slate-400 uppercase">
					<th class="py-1.5 pr-3">Date</th>
					<th class="py-1.5 pr-3 text-right">Power</th>
					<th class="py-1.5 pr-3 text-right">Streetlights</th>
					<th class="py-1.5 pr-3 text-right">Appliance damage</th>
					<th class="py-1.5 text-right">Total</th>
				</tr>
			</thead>
			<tbody class="tabular-nums">
				{#each [...stats.daily].reverse().filter((d) => dayTotal(d) > 0) as d (d.date)}
					<tr class="border-b border-slate-100">
						<td class="py-1 pr-3 text-slate-600">{d.date}</td>
						<td class="py-1 pr-3 text-right">{d.powerLoss || '—'}</td>
						<td class="py-1 pr-3 text-right">{d.streetlight || '—'}</td>
						<td class="py-1 pr-3 text-right">{d.applianceDamage || '—'}</td>
						<td class="py-1 text-right font-bold">{dayTotal(d)}</td>
					</tr>
				{/each}
			</tbody>
		</table>
		<p class="mt-1 text-[10px] text-slate-400">Days without reports are omitted.</p>
	</section>

	<footer class="mt-8 border-t border-slate-200 pt-3 text-[10px] leading-relaxed text-slate-400">
		LightWatch242 is a community reporting platform by First Glance Bahamas and is
		<b>not affiliated with Bahamas Power and Light</b> or any official utility provider. Data is
		community-submitted and may require verification. An area with more engaged reporters can show
		more activity than one with fewer; durations are approximate.
	</footer>
</div>

<style>
	/* Print only the report itself — hide the site banner/nav/footer that the
	   layout wraps around every page. */
	@media print {
		:global(.flex.min-h-dvh > *:not(main)) {
			display: none !important;
		}
	}
</style>
