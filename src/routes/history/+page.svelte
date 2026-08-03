<script lang="ts">
	import DemoBadge from '$lib/components/DemoBadge.svelte';
	import Seo from '$lib/components/Seo.svelte';
	import { timeAgo } from '$lib/format';

	let { data } = $props();

	const stats = $derived(data.stats);
	const periods = [
		{ days: 7, label: '7 days' },
		{ days: 30, label: '30 days' },
		{ days: 90, label: '90 days' }
	];

	// Categorical palette for the three issue families — validated for
	// lightness, chroma, CVD separation, and contrast on white.
	const SERIES = [
		{ key: 'powerLoss', label: 'Power', color: '#b57a00' },
		{ key: 'streetlight', label: 'Streetlights', color: '#0891b2' },
		{ key: 'applianceDamage', label: 'Appliance damage', color: '#3550a3' }
	] as const;

	// ---- chart geometry ------------------------------------------------------
	const W = 720;
	const H = 200;
	const PAD = { top: 10, right: 6, bottom: 22, left: 30 };
	const plotW = W - PAD.left - PAD.right;
	const plotH = H - PAD.top - PAD.bottom;

	const dayTotal = (d: (typeof stats.daily)[number]) =>
		d.powerLoss + d.streetlight + d.applianceDamage;

	const maxTotal = $derived(Math.max(4, ...stats.daily.map(dayTotal)));
	// A friendly round y-max: next multiple of 2/5/10 above the peak.
	const yMax = $derived.by(() => {
		const step = maxTotal <= 8 ? 2 : maxTotal <= 20 ? 5 : 10;
		return Math.ceil(maxTotal / step) * step;
	});
	const yTicks = $derived([yMax / 2, yMax]);

	const slot = $derived(plotW / Math.max(1, stats.daily.length));
	const barW = $derived(Math.max(2, Math.min(18, slot - 2)));
	const yScale = $derived(plotH / yMax);

	// Stacked segments per day, bottom-up, with a 2px surface gap between
	// segments: each non-bottom segment is trimmed at its BOTTOM edge, so the
	// gap sits between it and the segment below. The topmost segment carries
	// the 4px rounded data-end.
	type Seg = { y: number; h: number; color: string; top: boolean };
	function segmentsFor(d: (typeof stats.daily)[number]): Seg[] {
		const raw = SERIES.map((s) => ({ color: s.color, v: d[s.key] })).filter((s) => s.v > 0);
		const segs: Seg[] = [];
		let yCursor = H - PAD.bottom;
		raw.forEach((s, idx) => {
			yCursor -= s.v * yScale;
			const gap = idx > 0 ? 2 : 0;
			segs.push({
				y: yCursor,
				h: Math.max(1.5, s.v * yScale - gap),
				color: s.color,
				top: idx === raw.length - 1
			});
		});
		return segs;
	}

	/** Rounded-top rect path (radius clamped to the segment size). */
	function topRoundedRect(x: number, y: number, w: number, h: number): string {
		const r = Math.min(4, w / 2, h);
		return `M${x},${y + h} L${x},${y + r} Q${x},${y} ${x + r},${y} L${x + w - r},${y} Q${x + w},${y} ${x + w},${y + r} L${x + w},${y + h} Z`;
	}

	// X-axis date ticks: ~5 labels regardless of period length.
	const tickEvery = $derived(Math.max(1, Math.round(stats.daily.length / 5)));
	function shortDate(iso: string): string {
		const d = new Date(iso + 'T12:00:00Z');
		return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' });
	}

	// ---- hover tooltip ---------------------------------------------------------
	let hover = $state<number | null>(null);
	const hoverDay = $derived(hover === null ? null : stats.daily[hover]);

	const maxAreaReports = $derived(Math.max(1, ...stats.topAreas.map((a) => a.reports)));

	function fmtHours(h: number): string {
		if (h < 1) return `${Math.round(h * 60)} min`;
		if (h < 24) return `${h.toFixed(h < 10 ? 1 : 0)} h`;
		return `${(h / 24).toFixed(1)} days`;
	}
</script>

<Seo
	title="Outage history & trends for The Bahamas — LightWatch242"
	description="Browse the archive of community-reported power outages across The Bahamas: past verified clusters, how long they lasted, and which areas are affected most often."
/>

<div class="mx-auto max-w-5xl px-4 py-6">
	<div class="flex flex-wrap items-end justify-between gap-3">
		<div>
			<h1 class="text-2xl font-extrabold text-navy-800">Outage history</h1>
			<p class="mt-0.5 text-sm text-slate-500">
				What the community reported over time — reports leave the live map when they expire, but
				never leave the record.
			</p>
			{#if data.live === false}
				<!-- Degraded load: zeroed charts must not read as a quiet month. -->
				<p class="mt-2 rounded-xl bg-amber-50 px-3 py-2 text-sm font-semibold text-amber-900 ring-1 ring-amber-200">
					⚠️ We can't reach the outage database right now, so the history below is empty — not a
					record of zero outages. Try again in a minute.
				</p>
			{/if}
		</div>
		<div class="flex items-center gap-2">
			<DemoBadge mode={data.mode} />
			<nav class="flex gap-1" aria-label="Time period">
				{#each periods as p (p.days)}
					<a
						href="?days={p.days}"
						data-sveltekit-reload
						aria-current={stats.periodDays === p.days ? 'page' : undefined}
						class="rounded-full px-3.5 py-1.5 text-xs font-bold {stats.periodDays === p.days
							? 'bg-navy-700 text-white'
							: 'bg-slate-100 text-slate-600 hover:bg-slate-200'}"
					>
						{p.label}
					</a>
				{/each}
			</nav>
		</div>
	</div>

	<!-- KPI row -->
	<div class="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-4">
		<div class="rounded-2xl bg-white p-4 shadow-sm ring-1 ring-slate-100">
			<div class="text-2xl font-extrabold text-navy-800 tabular-nums">{stats.totalReports}</div>
			<div class="text-xs font-semibold text-slate-500">reports</div>
		</div>
		<div class="rounded-2xl bg-white p-4 shadow-sm ring-1 ring-slate-100">
			<div class="text-2xl font-extrabold text-gold-600 tabular-nums">{stats.verifiedEvents}</div>
			<div class="text-xs font-semibold text-slate-500">verified outages</div>
		</div>
		<div class="rounded-2xl bg-white p-4 shadow-sm ring-1 ring-slate-100">
			<div class="text-2xl font-extrabold text-navy-800 tabular-nums">{stats.areasAffected}</div>
			<div class="text-xs font-semibold text-slate-500">areas affected</div>
		</div>
		<div class="rounded-2xl bg-white p-4 shadow-sm ring-1 ring-slate-100">
			<div class="text-2xl font-extrabold text-navy-800 tabular-nums">
				{stats.medianOutageHours === null ? '—' : `~${fmtHours(stats.medianOutageHours)}`}
			</div>
			<div class="text-xs font-semibold text-slate-500">median verified outage</div>
		</div>
	</div>

	{#if stats.totalReports === 0}
		<div class="mt-6 rounded-2xl bg-white p-10 text-center shadow-sm ring-1 ring-slate-100">
			<div class="text-3xl">🌤️</div>
			<h2 class="mt-2 text-lg font-extrabold text-navy-800">Nothing on record yet</h2>
			<p class="mx-auto mt-1 max-w-md text-sm text-slate-500">
				No community reports in the last {stats.periodDays} days. History builds itself as reports come
				in — check back after the next outage.
			</p>
		</div>
	{:else}
		<!-- Daily reports chart -->
		<section class="mt-6 rounded-2xl bg-white p-5 shadow-sm ring-1 ring-slate-100">
			<div class="flex flex-wrap items-center justify-between gap-2">
				<h2 class="text-sm font-extrabold tracking-wide text-navy-700 uppercase">
					Reports per day
				</h2>
				<div class="flex flex-wrap gap-x-4 gap-y-1" aria-hidden="true">
					{#each SERIES as s (s.key)}
						<span class="flex items-center gap-1.5 text-xs text-slate-600">
							<span class="h-2.5 w-2.5 rounded-full" style="background:{s.color}"></span>
							{s.label}
						</span>
					{/each}
				</div>
			</div>

			<div class="relative mt-3">
				<svg viewBox="0 0 {W} {H}" class="w-full" role="img" aria-label="Daily report counts by issue type">
					<!-- recessive grid + y labels -->
					{#each yTicks as t (t)}
						<line
							x1={PAD.left}
							x2={W - PAD.right}
							y1={H - PAD.bottom - t * yScale}
							y2={H - PAD.bottom - t * yScale}
							stroke="#eef1f6"
							stroke-width="1"
						/>
						<text
							x={PAD.left - 6}
							y={H - PAD.bottom - t * yScale + 3.5}
							text-anchor="end"
							font-size="10"
							fill="#94a3b8"
							font-family="inherit"
							style="font-variant-numeric: tabular-nums">{t}</text>
					{/each}
					<line
						x1={PAD.left}
						x2={W - PAD.right}
						y1={H - PAD.bottom}
						y2={H - PAD.bottom}
						stroke="#dbe1ea"
						stroke-width="1"
					/>

					{#each stats.daily as d, i (d.date)}
						{@const x = PAD.left + i * slot + (slot - barW) / 2}
						<!-- stacked segments -->
						{#each segmentsFor(d) as seg (seg.y)}
							{#if seg.top}
								<path d={topRoundedRect(x, seg.y, barW, seg.h)} fill={seg.color} opacity={hover === null || hover === i ? 1 : 0.45} />
							{:else}
								<rect {x} y={seg.y} width={barW} height={seg.h} fill={seg.color} opacity={hover === null || hover === i ? 1 : 0.45} />
							{/if}
						{/each}
						<!-- x tick labels -->
						{#if i % tickEvery === 0}
							<text
								x={x + barW / 2}
								y={H - 7}
								text-anchor="middle"
								font-size="10"
								fill="#94a3b8"
								font-family="inherit">{shortDate(d.date)}</text>
						{/if}
						<!-- full-height hover target (bigger than the mark) -->
						<rect
							x={PAD.left + i * slot}
							y={PAD.top}
							width={slot}
							height={plotH}
							fill="transparent"
							role="presentation"
							onmouseenter={() => (hover = i)}
							onmouseleave={() => (hover = null)}
						/>
					{/each}
				</svg>

				{#if hoverDay}
					{@const i = hover ?? 0}
					<div
						class="pointer-events-none absolute -top-1 z-10 w-48 rounded-lg bg-navy-800 px-3 py-2 text-white shadow-lg"
						style="left: clamp(0px, calc({((PAD.left + i * slot + slot / 2) / W) * 100}% - 6rem), calc(100% - 12rem))"
					>
						<div class="text-[11px] font-bold">{shortDate(hoverDay.date)}</div>
						<div class="mt-1 space-y-0.5 text-[11px]">
							{#each SERIES as s (s.key)}
								<div class="flex items-center justify-between gap-3">
									<span class="flex items-center gap-1.5">
										<span class="h-2 w-2 rounded-full" style="background:{s.color}"></span>
										{s.label}
									</span>
									<b class="tabular-nums">{hoverDay[s.key]}</b>
								</div>
							{/each}
							<div class="mt-1 flex items-center justify-between gap-3 border-t border-white/20 pt-1">
								<span>Total</span><b class="tabular-nums">{dayTotal(hoverDay)}</b>
							</div>
						</div>
					</div>
				{/if}
			</div>

			<details class="mt-3">
				<summary class="cursor-pointer text-xs font-semibold text-slate-500 hover:text-navy-700">
					View as table
				</summary>
				<div class="mt-2 max-h-64 overflow-y-auto overflow-x-auto rounded-xl ring-1 ring-slate-100">
					<table class="w-full min-w-[420px] text-xs">
						<thead class="sticky top-0 bg-slate-50">
							<tr class="text-left font-bold text-slate-500">
								<th class="px-3 py-2">Date</th>
								<th class="px-3 py-2 text-right">Power</th>
								<th class="px-3 py-2 text-right">Streetlights</th>
								<th class="px-3 py-2 text-right">Appliance damage</th>
								<th class="px-3 py-2 text-right">Total</th>
							</tr>
						</thead>
						<tbody class="tabular-nums">
							{#each [...stats.daily].reverse() as d (d.date)}
								<tr class="border-t border-slate-100">
									<td class="px-3 py-1.5 text-slate-600">{d.date}</td>
									<td class="px-3 py-1.5 text-right">{d.powerLoss}</td>
									<td class="px-3 py-1.5 text-right">{d.streetlight}</td>
									<td class="px-3 py-1.5 text-right">{d.applianceDamage}</td>
									<td class="px-3 py-1.5 text-right font-bold">{dayTotal(d)}</td>
								</tr>
							{/each}
						</tbody>
					</table>
				</div>
			</details>
		</section>

		<!-- Most affected areas -->
		<section class="mt-5 rounded-2xl bg-white p-5 shadow-sm ring-1 ring-slate-100">
			<h2 class="text-sm font-extrabold tracking-wide text-navy-700 uppercase">
				Most affected areas
			</h2>
			<div class="mt-3 overflow-x-auto">
				<table class="w-full min-w-[560px] text-sm">
					<thead>
						<tr class="text-left text-[11px] font-bold text-slate-400 uppercase">
							<th class="py-2 pr-3">Area</th>
							<th class="w-1/3 py-2 pr-3">Reports</th>
							<th class="py-2 pr-3 text-right">Verified outages</th>
							<th class="py-2 text-right">Last report</th>
						</tr>
					</thead>
					<tbody>
						{#each stats.topAreas as a (a.island + a.area)}
							<tr class="border-t border-slate-100">
								<td class="py-2.5 pr-3">
									<div class="font-bold text-navy-800">{a.area}</div>
									<div class="text-xs text-slate-400">{a.island}</div>
								</td>
								<td class="py-2.5 pr-3">
									<div class="flex items-center gap-2">
										<div class="h-3 flex-1 overflow-hidden rounded-full bg-slate-100">
											<div
												class="h-full rounded-full"
												style="width:{(a.reports / maxAreaReports) * 100}%; background:#b57a00"
											></div>
										</div>
										<span class="w-8 text-right text-xs font-bold text-navy-800 tabular-nums">
											{a.reports}
										</span>
									</div>
								</td>
								<td class="py-2.5 pr-3 text-right">
									{#if a.verifiedEvents > 0}
										<span class="rounded-full bg-gold-100 px-2 py-0.5 text-xs font-bold text-gold-700 tabular-nums">
											{a.verifiedEvents}
										</span>
									{:else}
										<span class="text-xs text-slate-300">—</span>
									{/if}
								</td>
								<td class="py-2.5 text-right text-xs text-slate-500">{timeAgo(a.lastReportAt)}</td>
							</tr>
						{/each}
					</tbody>
				</table>
			</div>
		</section>

		<p class="mt-4 text-center text-[11px] leading-relaxed text-slate-400">
			Community-reported data — an area with more engaged reporters can show more activity than one
			with fewer. Durations are approximate, measured from first report to confirmed or apparent
			restoration.
		</p>
	{/if}
</div>
