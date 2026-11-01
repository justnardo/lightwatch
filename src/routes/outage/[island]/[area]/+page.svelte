<script lang="ts">
	import { browser } from '$app/environment';
	import { currentAttribution } from '$lib/attribution';
	import AreaAlertBell from '$lib/components/AreaAlertBell.svelte';
	import { getConfirmedMap, markConfirmed } from '$lib/confirmed';
	import DemoBadge from '$lib/components/DemoBadge.svelte';
	import IssueIcon from '$lib/components/IssueIcon.svelte';
	import Seo from '$lib/components/Seo.svelte';
	import ShareButtons from '$lib/components/ShareButtons.svelte';
	import { eventStatusMeta, ISSUE_TYPES } from '$lib/constants';
	import { timeAgo } from '$lib/format';
	import { areaPath } from '$lib/slug';

	let { data } = $props();

	const primary = $derived(data.events[0] ?? null);
	const hasOngoing = $derived(
		primary !== null && (primary.status === 'active' || primary.status === 'monitoring')
	);

	// One-tap confirmation, same contract as the live-map sidebar: a minimal
	// report the clustering engine attaches to this area. `lw-confirmed` is
	// shared with the sidebar and report form, so someone who already
	// reported this outage sees "already counted" instead of the button.
	let confirming = $state(false);
	let confirmedHere = $state(false);
	let alreadyCounted = $state(false);
	let confirmError = $state('');

	$effect(() => {
		if (!browser || !primary) return;
		confirmedHere = getConfirmedMap()[primary.id] === true;
	});

	async function confirmOutage(): Promise<void> {
		if (!primary || confirming || confirmedHere) return;
		confirming = true;
		confirmError = '';
		try {
			const res = await fetch('/api/reports', {
				method: 'POST',
				headers: { 'content-type': 'application/json' },
				body: JSON.stringify({
					issueType:
						primary.dominantIssueType ??
						(primary.issueFamily === 'streetlight' ? 'broken_streetlight' : 'power_outage'),
					island: data.island,
					area: data.area,
					attribution: currentAttribution()
				})
			});
			const body = await res.json();
			if (!res.ok || !body.ok) {
				confirmError = body.error ?? 'Could not confirm — please try again.';
				return;
			}
			alreadyCounted = body.alreadyCounted === true;
			confirmedHere = true;
			markConfirmed(body.event?.id ?? primary.id);
		} catch {
			confirmError = 'Network error — please try again.';
		} finally {
			confirming = false;
		}
	}

	const reportHref = $derived(
		`/report?island=${encodeURIComponent(data.island)}&area=${encodeURIComponent(data.area)}`
	);

	const seoTitle = $derived(
		hasOngoing
			? `Power outage in ${data.area}, ${data.island} — LightWatch242`
			: `Is the power out in ${data.area}, ${data.island}? — LightWatch242`
	);
	const seoDesc = $derived(
		primary && primary.status === 'active'
			? `${data.area}, ${data.island} has a verified outage cluster right now — ${primary.uniqueReporterCount} neighbours have confirmed it. See live status and add your report on LightWatch242.`
			: primary && primary.status === 'monitoring'
				? `Outage reports are coming in from ${data.area}, ${data.island}. See live community status and add your report on LightWatch242.`
				: `Live community-reported outage status for ${data.area}, ${data.island}. Check current reports, see the history, and report in 30 seconds on LightWatch242.`
	);

	const shareText = $derived(
		primary && primary.status === 'active'
			? `⚡ Verified power outage in ${data.area}, ${data.island} — ${primary.uniqueReporterCount} neighbours confirmed on LightWatch242. Live status here:`
			: primary && primary.status === 'monitoring'
				? `⚡ Outage reports coming in from ${data.area}, ${data.island} on LightWatch242 — confirm if you're affected:`
				: `Live outage status for ${data.area}, ${data.island} on LightWatch242 — check and report here:`
	);
</script>

<Seo title={seoTitle} description={seoDesc} />

<div class="mx-auto max-w-2xl px-4 py-6">
	<nav class="flex items-center gap-2 text-xs font-semibold text-slate-400">
		<a href="/" class="hover:text-navy-700">Live map</a>
		<span>›</span>
		<a href="/outage" class="hover:text-navy-700">Outages by area</a>
		<span>›</span>
		<span class="text-slate-600">{data.area}</span>
	</nav>

	<div class="mt-3 flex items-start justify-between gap-3">
		<div>
			<h1 class="text-2xl font-extrabold text-navy-800">{data.area}</h1>
			<p class="text-sm text-slate-500">{data.island}, The Bahamas</p>
		</div>
		<DemoBadge mode={data.mode} />
	</div>

	<!-- Status card -->
	{#if primary}
		{@const meta = eventStatusMeta(primary.status, primary.uniqueReporterCount)}
		<div class="mt-4 rounded-2xl border-l-4 bg-white p-5 shadow-sm ring-1 ring-slate-100" style="border-color:{meta.color}">
			<div class="flex items-center justify-between gap-2">
				<span class="rounded-full px-3 py-1 text-xs font-bold text-white" style="background:{meta.color}">
					{meta.label}
				</span>
				{#if primary.lastReportedAt}
					<span class="text-xs text-slate-400">Last report {timeAgo(primary.lastReportedAt)}</span>
				{/if}
			</div>
			<p class="mt-3 text-sm leading-relaxed text-slate-600">
				{#if primary.status === 'active'}
					<b class="text-navy-800">{primary.uniqueReporterCount} different people</b> have confirmed
					{primary.dominantIssueType
						? ISSUE_TYPES[primary.dominantIssueType].label.toLowerCase()
						: 'an outage'} here — this is a verified outage cluster.
				{:else if primary.status === 'monitoring'}
					{primary.uniqueReporterCount === 1
						? 'One person has reported this so far.'
						: `${primary.uniqueReporterCount} people have reported this so far.`}
					{3 - primary.uniqueReporterCount > 0
						? ` ${3 - primary.uniqueReporterCount} more ${3 - primary.uniqueReporterCount === 1 ? 'report' : 'reports'} from neighbours will mark it verified.`
						: ''}
				{:else if primary.status === 'possibly_restored'}
					Reports have gone quiet — power may be back on in this area.
				{:else}
					The most recent outage here has been marked restored.
				{/if}
				{#if primary.firstReportedAt}
					First reported {timeAgo(primary.firstReportedAt)}.
				{/if}
			</p>
			{#if primary.moderatorNote}
				<div class="mt-3 rounded-lg bg-gold-50 px-3 py-2 text-xs leading-relaxed text-slate-700 ring-1 ring-gold-200">
					<b>Moderator update:</b>
					{primary.moderatorNote}
				</div>
			{/if}

			{#if hasOngoing}
				{#if confirmedHere}
					<p class="mt-4 text-sm font-bold text-emerald-600">
						{alreadyCounted
							? '✓ You already reported this outage — you only count once, but sharing below helps.'
							: '✓ Confirmed — thanks for helping verify this'}
					</p>
				{:else}
					<button
						onclick={confirmOutage}
						disabled={confirming}
						class="mt-4 w-full rounded-xl bg-gold-400 px-4 py-3 text-sm font-extrabold text-navy-900 shadow-sm transition-colors hover:bg-gold-300 disabled:opacity-50"
					>
						{#if confirming}
							Confirming…
						{:else if primary.issueFamily === 'streetlight'}
							🔦 This light is still out
						{:else}
							⚡ My power is out too
						{/if}
					</button>
					{#if confirmError}
						<p class="mt-2 text-xs font-semibold text-red-600">{confirmError}</p>
					{/if}
				{/if}
			{/if}
		</div>
	{:else if !data.live}
		<!-- Data unreachable: never show the green all-clear card on a guess. -->
		<div class="mt-4 rounded-2xl bg-white p-5 text-center shadow-sm ring-1 ring-amber-200">
			<div class="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-amber-100 text-2xl">
				⚠️
			</div>
			<h2 class="mt-2 text-base font-extrabold text-navy-800">Live status unavailable</h2>
			<p class="mt-1 text-sm leading-relaxed text-slate-500">
				We can't load the current outage data for {data.area} right now —
				<b class="text-navy-700">this does not mean the power is on</b>. Try again in a minute, or
				report what you're seeing.
			</p>
			<a
				href={reportHref}
				class="mt-3 inline-block rounded-xl bg-gold-400 px-4 py-2.5 text-sm font-extrabold text-navy-900 hover:bg-gold-300"
			>
				⚡ Report an issue in {data.area}
			</a>
		</div>
	{:else}
		<div class="mt-4 rounded-2xl bg-white p-5 text-center shadow-sm ring-1 ring-slate-100">
			<div class="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-green-100 text-2xl">
				✅
			</div>
			<h2 class="mt-2 text-base font-extrabold text-navy-800">No active outages reported</h2>
			<p class="mt-1 text-sm leading-relaxed text-slate-500">
				Nothing is currently reported in {data.area}. If your power or a streetlight is out, be the
				first to put it on the map.
			</p>
			<a
				href={reportHref}
				class="mt-3 inline-block rounded-xl bg-gold-400 px-4 py-2.5 text-sm font-extrabold text-navy-900 hover:bg-gold-300"
			>
				⚡ Report an issue in {data.area}
			</a>
		</div>
	{/if}

	<!-- Area alerts -->
	<div class="mt-3">
		<AreaAlertBell island={data.island} area={data.area} />
	</div>

	<!-- Share -->
	<div class="mt-5">
		<h2 class="mb-2 text-sm font-bold text-navy-700">
			{hasOngoing ? 'Let your neighbours know' : 'Share this page'}
		</h2>
		<ShareButtons
			text={shareText}
			path={areaPath(data.island, data.area)}
			whatsappLabel={hasOngoing
				? 'Share on WhatsApp — help your area get verified'
				: 'Share on WhatsApp'}
		/>
	</div>

	<!-- Recent reports -->
	{#if data.reports.length > 0}
		<h2 class="mt-6 mb-2 text-sm font-bold text-navy-700">Recent reports</h2>
		<ul class="space-y-1.5">
			{#each data.reports as report (report.id)}
				<li class="rounded-xl bg-white px-3 py-2.5 shadow-sm ring-1 ring-slate-100">
					<div class="flex items-center justify-between gap-2">
						<span class="flex items-center gap-1.5 text-sm font-bold text-navy-800">
							<IssueIcon type={report.issueType} class="text-slate-400" />
							{ISSUE_TYPES[report.issueType].label}
						</span>
						<span class="shrink-0 text-[11px] text-slate-400">{timeAgo(report.createdAt)}</span>
					</div>
					{#if report.description}
						<p class="mt-1 text-xs text-slate-500 italic">“{report.description}”</p>
					{/if}
				</li>
			{/each}
		</ul>
	{/if}

	<!-- All-time -->
	{#if data.stat}
		<div class="mt-6 grid grid-cols-3 gap-2 text-center">
			<div class="rounded-xl bg-white px-2 py-3 shadow-sm ring-1 ring-slate-100">
				<div class="text-xl font-black text-navy-800 tabular-nums">{data.stat.totalReports}</div>
				<div class="text-[10px] font-bold tracking-wider text-slate-400 uppercase">All-time reports</div>
			</div>
			<div class="rounded-xl bg-white px-2 py-3 shadow-sm ring-1 ring-slate-100">
				<div class="text-xl font-black text-navy-800 tabular-nums">{data.stat.activeReports}</div>
				<div class="text-[10px] font-bold tracking-wider text-slate-400 uppercase">Active now</div>
			</div>
			<div class="rounded-xl bg-white px-2 py-3 shadow-sm ring-1 ring-slate-100">
				<div class="text-xl font-black text-navy-800 tabular-nums">{data.stat.resolvedReports}</div>
				<div class="text-[10px] font-bold tracking-wider text-slate-400 uppercase">Resolved</div>
			</div>
		</div>
	{/if}

	<div class="mt-6 grid gap-2">
		{#if primary}
			<a
				href={reportHref}
				class="rounded-xl bg-navy-700 px-4 py-3 text-center text-sm font-bold text-white hover:bg-navy-600"
			>
				File a full report for {data.area}
			</a>
		{/if}
		<a
			href="/"
			class="rounded-xl bg-white px-4 py-3 text-center text-sm font-bold text-navy-700 ring-1 ring-navy-200 hover:bg-navy-50"
		>
			🗺️ View the live map
		</a>
	</div>

	<p class="mt-4 text-center text-[11px] leading-relaxed text-slate-400">
		Status is community-reported and may lag reality. For electrical emergencies call BPL (302-1800)
		or 919.
	</p>
</div>
