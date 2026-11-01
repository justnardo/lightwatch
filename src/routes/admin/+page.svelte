<script lang="ts">
	import { enhance } from '$app/forms';
	import { page } from '$app/state';
	import DemoBadge from '$lib/components/DemoBadge.svelte';
	import IssueIcon from '$lib/components/IssueIcon.svelte';
	import { EVENT_STATUS_META, eventStatusMeta, ISSUE_TYPES, REPORT_STATUS_META } from '$lib/constants';
	import { timeAgo, timeUntil } from '$lib/format';
	import type { AreaFollower, Report } from '$lib/types';

	let { data, form } = $props();

	type Tab = 'queue' | 'clusters' | 'messages' | 'notices' | 'alerts' | 'analytics';
	const TABS: Tab[] = ['queue', 'clusters', 'messages', 'notices', 'alerts', 'analytics'];
	// Filter links reload the page with ?tab=… so the admin lands back on the
	// tab they were using instead of being bounced to the queue.
	const urlTab = page.url.searchParams.get('tab');
	let tab = $state<Tab>(TABS.includes(urlTab as Tab) ? (urlTab as Tab) : 'queue');

	const SOURCE_LABEL: Record<string, string> = {
		whatsapp: 'WhatsApp',
		web: 'Web form',
		admin: 'Admin',
		api: 'API'
	};

	const CHANNEL_LABEL: Record<string, string> = {
		search: 'Search',
		social: 'Social',
		whatsapp: 'WhatsApp',
		push: 'Push alerts',
		referral: 'Other sites',
		direct: 'Direct',
		unknown: 'Not recorded'
	};

	function formatMinutes(mins: number): string {
		if (mins < 1) return '< 1 min';
		if (mins < 90) return `${Math.round(mins)} min`;
		return `${(mins / 60).toFixed(1)} h`;
	}

	const flaggedCount = $derived(
		data.authed ? data.reports.filter((r) => r.isFlagged && !r.isHidden).length : 0
	);
	const unreadCount = $derived(
		data.authed ? data.messages.filter((m) => !m.isRead).length : 0
	);
	const pendingAlertCount = $derived(
		data.authed ? data.alerts.filter((a) => a.sentAt === null).length : 0
	);
	const followedAreaCount = $derived(
		data.authed ? new Set(data.followers.map((f) => `${f.island}|${f.area}`)).size : 0
	);

	const ALERT_KIND_META: Record<string, { label: string; classes: string }> = {
		verified: { label: 'Verified', classes: 'bg-gold-100 text-gold-700' },
		possibly_restored: { label: 'Restore check', classes: 'bg-sky-100 text-sky-700' },
		resolved: { label: 'Resolved', classes: 'bg-green-100 text-green-700' },
		moderator_update: { label: 'Mod update', classes: 'bg-navy-50 text-navy-700' }
	};

	// ---- report queue filters -----------------------------------------------
	// The date window travels as ?from/?to and is applied in the database (the
	// queue only loads the newest 500 rows, so client-side date filtering would
	// silently miss older reports). Search and the dropdowns below filter the
	// loaded window instantly on the client.
	let queueSearch = $state('');
	let queueStatus = $state('all');
	let queueIsland = $state('all');
	let queueSource = $state('all');

	const queueIslands = $derived(
		data.authed ? [...new Set(data.reports.map((r) => r.island))].sort() : []
	);
	const queueSources = $derived(
		data.authed ? [...new Set(data.reports.map((r) => r.source))].sort() : []
	);
	const filteredReports = $derived.by(() => {
		if (!data.authed) return [];
		const q = queueSearch.trim().toLowerCase();
		return data.reports.filter(
			(r) =>
				(queueStatus === 'all' || r.status === queueStatus) &&
				(queueIsland === 'all' || r.island === queueIsland) &&
				(queueSource === 'all' || r.source === queueSource) &&
				(!q ||
					r.area.toLowerCase().includes(q) ||
					r.island.toLowerCase().includes(q) ||
					(r.description ?? '').toLowerCase().includes(q))
		);
	});
	const queueFiltersActive = $derived(
		queueSearch.trim() !== '' ||
			queueStatus !== 'all' ||
			queueIsland !== 'all' ||
			queueSource !== 'all'
	);

	/** UTC day string N days back — mirrors the server's calendar-aligned windows. */
	function dayAgo(days: number): string {
		return new Date(Date.now() - days * 86_400_000).toISOString().slice(0, 10);
	}

	/** "Jul 30" from a YYYY-MM-DD bucket (UTC, matching the buckets themselves). */
	function formatDay(iso: string): string {
		if (!iso) return '';
		return new Date(`${iso}T00:00:00Z`).toLocaleDateString('en-US', {
			month: 'short',
			day: 'numeric',
			timeZone: 'UTC'
		});
	}
	const DATE_PRESETS = $derived.by(() => {
		const today = dayAgo(0);
		return [
			{ label: 'All', from: null, to: null },
			{ label: 'Today', from: today, to: today },
			{ label: '7 days', from: dayAgo(6), to: today },
			{ label: '30 days', from: dayAgo(29), to: today }
		];
	});

	// ---- followers (alerts tab) ----------------------------------------------
	let followerSearch = $state('');
	let expandedAreas = $state<Record<string, boolean>>({});

	function followerChannel(phone: string): 'push' | 'whatsapp' {
		return phone.startsWith('push:') ? 'push' : 'whatsapp';
	}
	/** Push endpoint hashes are meaningless to humans — show a short handle. */
	function followerLabel(phone: string): string {
		return phone.startsWith('push:') ? `${phone.slice(5, 13)}…` : phone;
	}

	type FollowerGroup = {
		key: string;
		island: string;
		area: string;
		members: AreaFollower[];
		whatsapp: number;
		push: number;
		newestAt: string;
	};
	const followerGroups = $derived.by(() => {
		if (!data.authed) return [];
		const q = followerSearch.trim().toLowerCase();
		const map = new Map<string, FollowerGroup>();
		for (const f of data.followers) {
			// An area/island match keeps the whole group; otherwise a member stays
			// only if its own identifier matches (the "unsubscribe this number" case).
			if (
				q &&
				!f.area.toLowerCase().includes(q) &&
				!f.island.toLowerCase().includes(q) &&
				!f.phone.toLowerCase().includes(q)
			) {
				continue;
			}
			const key = `${f.island}|${f.area}`;
			let group = map.get(key);
			if (!group) {
				group = {
					key,
					island: f.island,
					area: f.area,
					members: [],
					whatsapp: 0,
					push: 0,
					newestAt: f.createdAt
				};
				map.set(key, group);
			}
			group.members.push(f);
			if (followerChannel(f.phone) === 'push') group.push += 1;
			else group.whatsapp += 1;
			if (f.createdAt > group.newestAt) group.newestAt = f.createdAt;
		}
		return [...map.values()].sort(
			(a, b) => b.members.length - a.members.length || a.area.localeCompare(b.area)
		);
	});

	// ---- pagination -----------------------------------------------------------
	// The queue and cluster lists can run to hundreds of rows during a big
	// event; pages are clamped so a shrinking list (e.g. after a refresh or a
	// narrower filter) can never point past the end.
	const QUEUE_PAGE_SIZE = 25;
	const CLUSTER_PAGE_SIZE = 12;
	let queuePage = $state(0);
	let clusterPage = $state(0);
	const queuePageCount = $derived(
		Math.max(1, Math.ceil(filteredReports.length / QUEUE_PAGE_SIZE))
	);
	const clusterPageCount = $derived(
		data.authed ? Math.max(1, Math.ceil(data.events.length / CLUSTER_PAGE_SIZE)) : 1
	);
	const queuePageSafe = $derived(Math.min(queuePage, queuePageCount - 1));
	const clusterPageSafe = $derived(Math.min(clusterPage, clusterPageCount - 1));
	const pagedReports = $derived(
		filteredReports.slice(queuePageSafe * QUEUE_PAGE_SIZE, (queuePageSafe + 1) * QUEUE_PAGE_SIZE)
	);
	const pagedEvents = $derived(
		data.authed
			? data.events.slice(
					clusterPageSafe * CLUSTER_PAGE_SIZE,
					(clusterPageSafe + 1) * CLUSTER_PAGE_SIZE
				)
			: []
	);
	$effect(() => {
		// Any filter change restarts from page 1 — a page number kept from a
		// different filter combination points at arbitrary rows.
		void [queueSearch, queueStatus, queueIsland, queueSource];
		queuePage = 0;
	});
</script>

<svelte:head>
	<title>Admin — LightWatch242</title>
	<meta name="robots" content="noindex" />
</svelte:head>

<div class="mx-auto max-w-6xl px-4 py-6">
	{#if !data.authed}
		<div class="mx-auto mt-10 max-w-sm rounded-2xl bg-white p-6 shadow-sm ring-1 ring-slate-100">
			<h1 class="text-xl font-extrabold text-navy-800">Moderator access</h1>
			<p class="mt-1 text-sm text-slate-500">Enter the admin passcode to continue.</p>
			<form method="POST" action="?/login" use:enhance class="mt-4">
				<input
					type="password"
					name="passcode"
					placeholder="Passcode"
					autocomplete="current-password"
					class="w-full rounded-xl border-slate-200 text-sm focus:border-gold-400 focus:ring-gold-400"
				/>
				{#if form?.message}
					<p class="mt-2 text-sm font-semibold text-red-600">{form.message}</p>
				{/if}
				<button
					class="mt-3 w-full rounded-xl bg-navy-700 px-4 py-2.5 text-sm font-bold text-white hover:bg-navy-600"
				>
					Sign in
				</button>
			</form>
			{#if data.isDemo}
				<p class="mt-3 text-[11px] leading-relaxed text-slate-400">
					Demo passcode: <code class="rounded bg-slate-100 px-1">lightwatch-demo</code> (override with
					the <code class="rounded bg-slate-100 px-1">ADMIN_PASSCODE</code> environment variable).
				</p>
			{/if}
		</div>
	{:else}
		<div class="flex flex-wrap items-center justify-between gap-3">
			<div>
				<h1 class="text-2xl font-extrabold text-navy-800">Moderation</h1>
				<p class="mt-0.5 text-sm text-slate-500">
					Review community reports, resolve clusters, hide abuse.
				</p>
			</div>
			<div class="flex items-center gap-2">
				<DemoBadge mode={data.mode} />
				<form method="POST" action="?/logout" use:enhance>
					<button class="rounded-lg bg-slate-100 px-3 py-1.5 text-xs font-bold text-slate-600 hover:bg-slate-200">
						Sign out
					</button>
				</form>
			</div>
		</div>

		<div class="mt-4 flex flex-wrap gap-1.5">
			<button
				class="rounded-full px-4 py-1.5 text-sm font-bold {tab === 'queue'
					? 'bg-navy-700 text-white'
					: 'bg-slate-100 text-slate-600 hover:bg-slate-200'}"
				onclick={() => (tab = 'queue')}
			>
				Report queue
				{#if flaggedCount > 0}
					<span class="ml-1 rounded-full bg-red-500 px-1.5 text-[10px] text-white">{flaggedCount}</span>
				{/if}
			</button>
			<button
				class="rounded-full px-4 py-1.5 text-sm font-bold {tab === 'clusters'
					? 'bg-navy-700 text-white'
					: 'bg-slate-100 text-slate-600 hover:bg-slate-200'}"
				onclick={() => (tab = 'clusters')}
			>
				Clusters ({data.events.length})
			</button>
			<button
				class="rounded-full px-4 py-1.5 text-sm font-bold {tab === 'messages'
					? 'bg-navy-700 text-white'
					: 'bg-slate-100 text-slate-600 hover:bg-slate-200'}"
				onclick={() => (tab = 'messages')}
			>
				Messages
				{#if unreadCount > 0}
					<span class="ml-1 rounded-full bg-sky-bright px-1.5 text-[10px] text-white">{unreadCount}</span>
				{/if}
			</button>
			<button
				class="rounded-full px-4 py-1.5 text-sm font-bold {tab === 'notices'
					? 'bg-navy-700 text-white'
					: 'bg-slate-100 text-slate-600 hover:bg-slate-200'}"
				onclick={() => (tab = 'notices')}
			>
				📢 Notices
			</button>
			<button
				class="rounded-full px-4 py-1.5 text-sm font-bold {tab === 'alerts'
					? 'bg-navy-700 text-white'
					: 'bg-slate-100 text-slate-600 hover:bg-slate-200'}"
				onclick={() => (tab = 'alerts')}
			>
				🔔 Alerts
				{#if pendingAlertCount > 0}
					<span class="ml-1 rounded-full bg-amber-500 px-1.5 text-[10px] text-white">{pendingAlertCount}</span>
				{/if}
			</button>
			<button
				class="rounded-full px-4 py-1.5 text-sm font-bold {tab === 'analytics'
					? 'bg-navy-700 text-white'
					: 'bg-slate-100 text-slate-600 hover:bg-slate-200'}"
				onclick={() => (tab = 'analytics')}
			>
				📈 Analytics
			</button>
		</div>

		{#snippet pager(
			page: number,
			pageCount: number,
			total: number,
			size: number,
			go: (n: number) => void
		)}
			{#if pageCount > 1}
				<div class="mt-4 flex flex-wrap items-center justify-between gap-2">
					<span class="text-xs text-slate-400 tabular-nums">
						{page * size + 1}–{Math.min((page + 1) * size, total)} of {total}
					</span>
					<div class="flex items-center gap-1.5">
						<button
							class="rounded-lg bg-slate-100 px-3 py-1.5 text-xs font-bold text-slate-600 ring-1 ring-slate-200 hover:bg-slate-200 disabled:opacity-40 disabled:hover:bg-slate-100"
							disabled={page === 0}
							onclick={() => go(page - 1)}
						>
							← Prev
						</button>
						<span class="px-1 text-xs font-semibold text-slate-500 tabular-nums">
							{page + 1} / {pageCount}
						</span>
						<button
							class="rounded-lg bg-slate-100 px-3 py-1.5 text-xs font-bold text-slate-600 ring-1 ring-slate-200 hover:bg-slate-200 disabled:opacity-40 disabled:hover:bg-slate-100"
							disabled={page >= pageCount - 1}
							onclick={() => go(page + 1)}
						>
							Next →
						</button>
					</div>
				</div>
			{/if}
		{/snippet}

		{#if tab === 'queue'}
			{#snippet reportActions(report: Report)}
				{#if report.status === 'reported'}
					<form method="POST" action="?/reportStatus" use:enhance>
						<input type="hidden" name="id" value={report.id} />
						<input type="hidden" name="status" value="resolved" />
						<button class="rounded-lg bg-green-50 px-2.5 py-1.5 text-[11px] font-bold text-green-700 ring-1 ring-green-200 hover:bg-green-100">
							Resolve
						</button>
					</form>
				{/if}
				<form method="POST" action="?/flag" use:enhance>
					<input type="hidden" name="id" value={report.id} />
					<input type="hidden" name="flagged" value={report.isFlagged ? 'false' : 'true'} />
					<button class="rounded-lg bg-amber-50 px-2.5 py-1.5 text-[11px] font-bold text-amber-700 ring-1 ring-amber-200 hover:bg-amber-100">
						{report.isFlagged ? 'Unflag' : 'Flag'}
					</button>
				</form>
				<form method="POST" action="?/hide" use:enhance>
					<input type="hidden" name="id" value={report.id} />
					<input type="hidden" name="hidden" value={report.isHidden ? 'false' : 'true'} />
					<button class="rounded-lg bg-slate-100 px-2.5 py-1.5 text-[11px] font-bold text-slate-600 ring-1 ring-slate-200 hover:bg-slate-200">
						{report.isHidden ? 'Unhide' : 'Hide'}
					</button>
				</form>
			{/snippet}

			<!-- Filter bar: date window reloads from the server; the rest is instant. -->
			<div class="mt-4 rounded-2xl bg-white p-3 shadow-sm ring-1 ring-slate-100">
				<div class="flex flex-wrap items-center gap-2">
					<div class="flex items-center gap-1 rounded-xl bg-slate-100 p-1 ring-1 ring-slate-200">
						{#each DATE_PRESETS as preset (preset.label)}
							{@const active = data.queueFrom === preset.from && data.queueTo === preset.to}
							<a
								href="?tab=queue{preset.from ? `&from=${preset.from}&to=${preset.to}` : ''}"
								class="rounded-lg px-2.5 py-1 text-xs font-bold {active
									? 'bg-navy-700 text-white'
									: 'bg-white text-navy-700 ring-1 ring-slate-200 hover:bg-navy-50'}"
							>
								{preset.label}
							</a>
						{/each}
					</div>
					<form method="GET" class="flex flex-wrap items-center gap-1.5">
						<input type="hidden" name="tab" value="queue" />
						<input
							type="date"
							name="from"
							value={data.queueFrom ?? ''}
							aria-label="From date"
							class="rounded-lg border-slate-200 py-1 text-xs text-slate-600 focus:border-gold-400 focus:ring-gold-400"
						/>
						<span class="text-xs text-slate-400">to</span>
						<input
							type="date"
							name="to"
							value={data.queueTo ?? ''}
							aria-label="To date"
							class="rounded-lg border-slate-200 py-1 text-xs text-slate-600 focus:border-gold-400 focus:ring-gold-400"
						/>
						<button class="rounded-lg bg-navy-700 px-3 py-1.5 text-xs font-bold text-white hover:bg-navy-600">
							Apply
						</button>
					</form>
				</div>
				<div class="mt-2 flex flex-wrap items-center gap-1.5">
					<input
						type="search"
						placeholder="Search area, island or description…"
						bind:value={queueSearch}
						class="w-full max-w-xs rounded-lg border-slate-200 py-1.5 text-xs text-slate-700 focus:border-gold-400 focus:ring-gold-400"
					/>
					<select
						bind:value={queueStatus}
						aria-label="Status filter"
						class="rounded-lg border-slate-200 py-1.5 pr-8 text-xs font-semibold text-slate-600 focus:border-gold-400 focus:ring-gold-400"
					>
						<option value="all">All statuses</option>
						{#each Object.entries(REPORT_STATUS_META) as [value, meta] (value)}
							<option {value}>{meta.label}</option>
						{/each}
					</select>
					<select
						bind:value={queueIsland}
						aria-label="Island filter"
						class="rounded-lg border-slate-200 py-1.5 pr-8 text-xs font-semibold text-slate-600 focus:border-gold-400 focus:ring-gold-400"
					>
						<option value="all">All islands</option>
						{#each queueIslands as island (island)}
							<option value={island}>{island}</option>
						{/each}
					</select>
					<select
						bind:value={queueSource}
						aria-label="Source filter"
						class="rounded-lg border-slate-200 py-1.5 pr-8 text-xs font-semibold text-slate-600 focus:border-gold-400 focus:ring-gold-400"
					>
						<option value="all">All sources</option>
						{#each queueSources as source (source)}
							<option value={source}>{SOURCE_LABEL[source] ?? source}</option>
						{/each}
					</select>
					{#if queueFiltersActive}
						<button
							class="rounded-lg bg-slate-100 px-2.5 py-1.5 text-xs font-bold text-slate-500 hover:bg-slate-200"
							onclick={() => {
								queueSearch = '';
								queueStatus = 'all';
								queueIsland = 'all';
								queueSource = 'all';
							}}
						>
							✕ Clear
						</button>
						<span class="text-xs text-slate-400 tabular-nums">
							{filteredReports.length} of {data.reports.length} match
						</span>
					{/if}
				</div>
			</div>

			{#if filteredReports.length === 0}
				<p class="mt-8 text-center text-sm text-slate-400">
					{data.reports.length === 0
						? data.queueFrom || data.queueTo
							? 'No reports in this date range.'
							: 'No reports yet.'
						: 'No reports match these filters.'}
				</p>
			{/if}

			<!-- Mobile: card list -->
			<div class="mt-4 space-y-3 md:hidden">
				{#each pagedReports as report (report.id)}
					{@const meta = REPORT_STATUS_META[report.status]}
					<div class="rounded-2xl bg-white p-4 shadow-sm ring-1 ring-slate-100 {report.isHidden ? 'opacity-40' : ''} {report.isFlagged && !report.isHidden ? 'bg-red-50/50' : ''}">
						<div class="flex items-start justify-between gap-2">
							<div class="flex min-w-0 flex-wrap items-center gap-1.5 font-bold text-navy-800">
								<IssueIcon type={report.issueType} class="text-navy-500" />
								{ISSUE_TYPES[report.issueType].label}
								{#if report.isFlagged}
									<span class="rounded bg-red-100 px-1.5 py-px text-[10px] font-bold text-red-600">FLAGGED</span>
								{/if}
								{#if report.isHidden}
									<span class="rounded bg-slate-200 px-1.5 py-px text-[10px] font-bold text-slate-500">HIDDEN</span>
								{/if}
							</div>
							<span class="shrink-0 rounded-full px-2 py-0.5 text-[10px] font-bold text-white" style="background:{meta.color}">
								{meta.label}
							</span>
						</div>
						{#if report.description}
							<p class="mt-1.5 line-clamp-3 text-xs text-slate-500 italic">“{report.description}”</p>
						{/if}
						<div class="mt-1.5 text-xs text-slate-500">
							<span class="font-semibold text-slate-700">{report.area}</span>, {report.island}
							{#if report.latitude !== null}
								· {report.latitude?.toFixed(4)}, {report.longitude?.toFixed(4)}
							{/if}
						</div>
						<div class="mt-0.5 text-[11px] text-slate-400">
							{timeAgo(report.createdAt)} ·
							<span class="rounded bg-slate-100 px-1.5 py-0.5 font-semibold text-slate-500">{report.source}</span>
						</div>
						<div class="mt-3 flex flex-wrap gap-1.5">
							{@render reportActions(report)}
						</div>
					</div>
				{/each}
			</div>

			<!-- Desktop: table -->
			<div class="mt-4 hidden overflow-x-auto rounded-2xl bg-white shadow-sm ring-1 ring-slate-100 md:block">
				<table class="w-full min-w-[760px] text-sm">
					<thead class="bg-slate-50 text-left text-[11px] font-bold tracking-wider text-slate-400 uppercase">
						<tr>
							<th class="px-4 py-2.5">Report</th>
							<th class="px-4 py-2.5">Location</th>
							<th class="px-4 py-2.5">Source</th>
							<th class="px-4 py-2.5">Status</th>
							<th class="px-4 py-2.5 text-right">Actions</th>
						</tr>
					</thead>
					<tbody>
						{#each pagedReports as report (report.id)}
							{@const meta = REPORT_STATUS_META[report.status]}
							<tr class="border-t border-slate-50 {report.isHidden ? 'opacity-40' : ''} {report.isFlagged && !report.isHidden ? 'bg-red-50/50' : ''}">
								<td class="px-4 py-2.5">
									<div class="flex items-center gap-1.5 font-bold text-navy-800">
										<IssueIcon type={report.issueType} class="text-navy-500" />
										{ISSUE_TYPES[report.issueType].label}
										{#if report.isFlagged}
											<span class="ml-1 rounded bg-red-100 px-1.5 py-px text-[10px] font-bold text-red-600">FLAGGED</span>
										{/if}
										{#if report.isHidden}
											<span class="ml-1 rounded bg-slate-200 px-1.5 py-px text-[10px] font-bold text-slate-500">HIDDEN</span>
										{/if}
									</div>
									{#if report.description}
										<div class="mt-0.5 max-w-[260px] truncate text-xs text-slate-500 italic">
											“{report.description}”
										</div>
									{/if}
									<div class="text-[11px] text-slate-400">{timeAgo(report.createdAt)}</div>
								</td>
								<td class="px-4 py-2.5">
									<div class="font-semibold text-slate-700">{report.area}</div>
									<div class="text-[11px] text-slate-400">
										{report.island}
										{#if report.latitude !== null}
											· {report.latitude?.toFixed(4)}, {report.longitude?.toFixed(4)}
										{/if}
									</div>
								</td>
								<td class="px-4 py-2.5">
									<span class="rounded bg-slate-100 px-1.5 py-0.5 text-[11px] font-semibold text-slate-500">
										{report.source}
									</span>
								</td>
								<td class="px-4 py-2.5">
									<span class="rounded-full px-2 py-0.5 text-[10px] font-bold text-white" style="background:{meta.color}">
										{meta.label}
									</span>
								</td>
								<td class="px-4 py-2.5">
									<div class="flex justify-end gap-1">
										{@render reportActions(report)}
									</div>
								</td>
							</tr>
						{/each}
					</tbody>
				</table>
			</div>
			{@render pager(queuePageSafe, queuePageCount, filteredReports.length, QUEUE_PAGE_SIZE, (n) => (queuePage = n))}
		{:else if tab === 'clusters'}
			<div class="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
				{#each pagedEvents as event (event.id)}
					{@const meta = eventStatusMeta(event.status, event.uniqueReporterCount)}
					{@const isHeld = event.heldUntil != null && new Date(event.heldUntil).getTime() > Date.now()}
					<div class="rounded-2xl bg-white p-4 shadow-sm ring-1 {isHeld ? 'ring-2 ring-gold-300' : 'ring-slate-100'}">
						<div class="flex items-start justify-between gap-2">
							<div>
								<div class="font-extrabold text-navy-800">{event.area}</div>
								<div class="text-xs text-slate-400">{event.island}</div>
							</div>
							<div class="flex flex-col items-end gap-1">
								<span class="rounded-full px-2 py-0.5 text-[10px] font-bold text-white" style="background:{meta.color}">
									{meta.label}
								</span>
								{#if isHeld}
									<span class="rounded-full bg-gold-100 px-2 py-0.5 text-[10px] font-bold text-gold-700">📌 Ongoing</span>
								{/if}
							</div>
						</div>
						<div class="mt-2 text-xs text-slate-500">
							{event.issueFamily === 'power_loss' ? '⚡ Power loss' : '💡 Streetlight'} ·
							{event.reportCount} reports · <b>{event.uniqueReporterCount} unique reporters</b>
							<br />
							First {timeAgo(event.firstReportedAt)} · Last {timeAgo(event.lastReportedAt)}
						</div>
						<form method="POST" action="?/eventStatus" use:enhance class="mt-3 flex gap-1.5">
							<input type="hidden" name="id" value={event.id} />
							<select
								name="status"
								class="flex-1 rounded-lg border-slate-200 py-1 text-xs focus:border-gold-400 focus:ring-gold-400"
							>
								{#each Object.entries(EVENT_STATUS_META) as [key, m] (key)}
									<option value={key} selected={key === event.status}>{m.label}</option>
								{/each}
							</select>
							<button class="rounded-lg bg-navy-700 px-3 py-1 text-xs font-bold text-white hover:bg-navy-600">
								Update
							</button>
						</form>

						<!-- Confirmed-ongoing hold: suspends auto-expiry for 24h -->
						<div class="mt-2 flex items-center gap-1.5">
							{#if isHeld}
								<span class="flex-1 text-[11px] text-gold-700">
									Held ongoing — auto-releases {timeUntil(event.heldUntil)}
								</span>
								<form method="POST" action="?/eventHold" use:enhance>
									<input type="hidden" name="id" value={event.id} />
									<input type="hidden" name="hours" value="24" />
									<button class="rounded-lg bg-gold-50 px-2.5 py-1 text-[11px] font-bold text-gold-700 ring-1 ring-gold-200 hover:bg-gold-100">
										Renew 24h
									</button>
								</form>
								<form method="POST" action="?/eventHold" use:enhance>
									<input type="hidden" name="id" value={event.id} />
									<input type="hidden" name="release" value="true" />
									<button class="rounded-lg bg-slate-100 px-2.5 py-1 text-[11px] font-bold text-slate-600 ring-1 ring-slate-200 hover:bg-slate-200">
										Release
									</button>
								</form>
							{:else}
								<form method="POST" action="?/eventHold" use:enhance>
									<input type="hidden" name="id" value={event.id} />
									<input type="hidden" name="hours" value="24" />
									<button class="rounded-lg bg-slate-100 px-2.5 py-1 text-[11px] font-bold text-navy-700 ring-1 ring-slate-200 hover:bg-slate-200">
										📌 Hold as ongoing (24h)
									</button>
								</form>
							{/if}
						</div>

						<!-- Public moderator note + opt-in follower broadcast -->
						<form method="POST" action="?/eventNote" use:enhance class="mt-2">
							<input type="hidden" name="id" value={event.id} />
							<textarea
								name="note"
								rows="2"
								maxlength="300"
								value={event.moderatorNote ?? ''}
								placeholder="Public note (e.g. 'BPL crews on site, ETA this evening')"
								class="w-full rounded-lg border-slate-200 text-xs focus:border-gold-400 focus:ring-gold-400"
							></textarea>
							<div class="mt-1.5 flex items-center justify-between gap-2">
								<label class="flex items-center gap-1.5 text-[11px] text-slate-600">
									<input type="checkbox" name="notify" value="true" class="rounded border-slate-300 text-gold-500 focus:ring-gold-400" />
									Notify followers
								</label>
								<button class="rounded-lg bg-navy-700 px-3 py-1 text-[11px] font-bold text-white hover:bg-navy-600">
									Save note
								</button>
							</div>
							{#if event.moderatorNote}
								<p class="mt-1 text-[11px] text-slate-400">Current note set {timeAgo(event.moderatorNoteAt)}</p>
							{/if}
						</form>
					</div>
				{/each}
			</div>
			{@render pager(clusterPageSafe, clusterPageCount, data.events.length, CLUSTER_PAGE_SIZE, (n) => (clusterPage = n))}
		{:else if tab === 'messages'}
			{#if data.messages.length === 0}
				<p class="mt-8 text-center text-sm text-slate-400">No contact messages yet.</p>
			{:else}
				<div class="mt-4 space-y-3">
					{#each data.messages as msg (msg.id)}
						<div class="rounded-2xl bg-white p-4 shadow-sm ring-1 {msg.isRead ? 'ring-slate-100 opacity-70' : 'ring-sky-200'}">
							<div class="flex flex-wrap items-start justify-between gap-2">
								<div>
									<span class="font-extrabold text-navy-800">{msg.name}</span>
									{#if msg.phone}
											<a href="tel:{msg.phone}" class="ml-2 text-xs text-navy-500 underline">📞 {msg.phone}</a>
										{/if}
									{#if msg.email}
										<a href="mailto:{msg.email}" class="ml-2 text-xs text-navy-500 underline">{msg.email}</a>
									{/if}
									<span class="ml-2 rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-bold text-slate-500 uppercase">
										{msg.topic.replace('_', ' ')}
									</span>
									{#if !msg.isRead}
										<span class="ml-1 rounded-full bg-sky-bright px-1.5 py-0.5 text-[10px] font-bold text-white">NEW</span>
									{/if}
								</div>
								<span class="text-[11px] text-slate-400">{timeAgo(msg.createdAt)}</span>
							</div>
							<p class="mt-2 text-sm leading-relaxed whitespace-pre-line text-slate-700">{msg.message}</p>
							<form method="POST" action="?/messageRead" use:enhance class="mt-3">
								<input type="hidden" name="id" value={msg.id} />
								<input type="hidden" name="read" value={msg.isRead ? 'false' : 'true'} />
								<button class="rounded-lg bg-slate-100 px-2.5 py-1 text-[11px] font-bold text-slate-600 ring-1 ring-slate-200 hover:bg-slate-200">
									{msg.isRead ? 'Mark unread' : 'Mark read'}
								</button>
							</form>
						</div>
					{/each}
				</div>
			{/if}
		{:else if tab === 'notices'}
			<div class="mt-4 rounded-2xl bg-white p-5 shadow-sm ring-1 ring-slate-100">
				<h2 class="text-sm font-extrabold tracking-wide text-navy-700 uppercase">
					Publish a notice
				</h2>
				<p class="mt-1 text-xs text-slate-500">
					Shown in the ticker on the live map. Use it to relay official BPL announcements —
					always include the link back to the source.
				</p>
				<form method="POST" action="?/noticeCreate" use:enhance class="mt-3">
					<textarea
						name="text"
						rows="2"
						maxlength="300"
						required
						placeholder="e.g. BPL advisory: planned maintenance in Coral Harbour Thursday 9 AM–1 PM."
						class="w-full rounded-xl border-slate-200 text-sm focus:border-gold-400 focus:ring-gold-400"
					></textarea>
					<div class="mt-2 flex flex-wrap gap-2">
						<input
							type="text"
							name="linkUrl"
							placeholder="Source link (e.g. BPL Facebook post)"
							class="min-w-0 flex-1 rounded-xl border-slate-200 text-sm focus:border-gold-400 focus:ring-gold-400"
						/>
						<button class="rounded-xl bg-gold-400 px-5 py-2 text-sm font-extrabold text-navy-900 hover:bg-gold-300">
							Publish
						</button>
					</div>
					{#if form?.message}
						<p class="mt-2 text-sm font-semibold text-red-600">{form.message}</p>
					{/if}
				</form>
			</div>

			<div class="mt-4 space-y-2.5">
				{#each data.notices as notice (notice.id)}
					<div class="flex items-start justify-between gap-3 rounded-2xl bg-white p-4 shadow-sm ring-1 {notice.isActive ? 'ring-gold-200' : 'ring-slate-100 opacity-60'}">
						<div class="min-w-0">
							<p class="text-sm leading-relaxed text-slate-700">{notice.text}</p>
							<div class="mt-1 flex flex-wrap items-center gap-2 text-[11px] text-slate-400">
								{timeAgo(notice.createdAt)}
								{#if notice.linkUrl}
									<a href={notice.linkUrl} target="_blank" rel="noopener noreferrer" class="text-navy-500 underline">
										{notice.linkUrl}
									</a>
								{/if}
								{#if notice.isActive}
									<span class="rounded-full bg-gold-100 px-1.5 py-px font-bold text-gold-700">LIVE</span>
								{:else}
									<span class="rounded-full bg-slate-100 px-1.5 py-px font-bold text-slate-500">RETIRED</span>
								{/if}
							</div>
						</div>
						<form method="POST" action="?/noticeActive" use:enhance class="shrink-0">
							<input type="hidden" name="id" value={notice.id} />
							<input type="hidden" name="active" value={notice.isActive ? 'false' : 'true'} />
							<button class="rounded-lg bg-slate-100 px-2.5 py-1 text-[11px] font-bold text-slate-600 ring-1 ring-slate-200 hover:bg-slate-200">
								{notice.isActive ? 'Retire' : 'Re-publish'}
							</button>
						</form>
					</div>
				{/each}
			</div>
		{:else if tab === 'analytics'}
			{@const maxSource = Math.max(1, ...data.analytics.bySource.map((s) => s.count))}
			<div class="mt-4 flex flex-wrap items-center justify-between gap-2">
				<div class="flex flex-wrap items-center gap-2">
					<p class="text-sm text-slate-500">Community activity, last</p>
					<div class="flex items-center gap-1 rounded-xl bg-slate-100 p-1 ring-1 ring-slate-200">
						{#each [7, 30, 90] as d (d)}
							<a
								href="?tab=analytics&days={d}"
								class="rounded-lg px-2.5 py-1 text-xs font-bold {data.analytics.periodDays === d
									? 'bg-navy-700 text-white'
									: 'bg-white text-navy-700 ring-1 ring-slate-200 hover:bg-navy-50'}"
							>
								{d} days
							</a>
						{/each}
					</div>
				</div>
				<div class="flex flex-wrap items-center gap-2">
					<a
						href="/admin/report?days={data.analytics.periodDays}"
						target="_blank"
						rel="noopener"
						class="rounded-xl bg-gold-400 px-4 py-2 text-sm font-extrabold text-navy-900 hover:bg-gold-300"
					>
						🖨 Printable report
					</a>
					<div class="flex items-center gap-1 rounded-xl bg-slate-100 p-1 ring-1 ring-slate-200">
						<span class="pl-2 text-xs font-bold text-slate-500">CSV</span>
						{#each [7, 30, 90] as d (d)}
							<a
								href="/admin/export?days={d}"
								class="rounded-lg bg-white px-2.5 py-1 text-xs font-bold text-navy-700 ring-1 ring-slate-200 hover:bg-navy-50"
								download
							>
								{d}d
							</a>
						{/each}
					</div>
				</div>
			</div>

			<div class="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
				<div class="rounded-2xl bg-white p-4 shadow-sm ring-1 ring-slate-100">
					<div class="text-2xl font-extrabold text-navy-800 tabular-nums">{data.history.totalReports}</div>
					<div class="text-xs font-semibold text-slate-500">reports</div>
				</div>
				<div class="rounded-2xl bg-white p-4 shadow-sm ring-1 ring-slate-100">
					<div class="text-2xl font-extrabold text-gold-600 tabular-nums">{data.history.verifiedEvents}</div>
					<div class="text-xs font-semibold text-slate-500">verified outages</div>
				</div>
				<div class="rounded-2xl bg-white p-4 shadow-sm ring-1 ring-slate-100">
					<div class="text-2xl font-extrabold text-navy-800 tabular-nums">{data.history.areasAffected}</div>
					<div class="text-xs font-semibold text-slate-500">areas affected</div>
				</div>
				<div class="rounded-2xl bg-white p-4 shadow-sm ring-1 ring-slate-100">
					<div class="text-2xl font-extrabold text-navy-800 tabular-nums">
						{data.analytics.followers}
						{#if data.analytics.newFollowers > 0}
							<span class="text-sm font-bold text-green-600">+{data.analytics.newFollowers}</span>
						{/if}
					</div>
					<div class="text-xs font-semibold text-slate-500">
						area followers{data.analytics.newFollowers > 0 ? ' (new this period)' : ''}
					</div>
				</div>
			</div>

			<!-- Reporter growth: who's reporting, who comes back, how they found us. -->
			{#if data.analytics.growth}
				{@const g = data.analytics.growth}
				{@const maxChannel = Math.max(1, ...g.byChannel.map((c) => c.count))}
				<div class="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-3">
					<div class="rounded-2xl bg-white p-4 shadow-sm ring-1 ring-slate-100">
						<div class="text-2xl font-extrabold text-navy-800 tabular-nums">
							{g.uniqueReporters}
							{#if g.newReporters > 0}
								<span class="text-sm font-bold text-green-600">+{g.newReporters} new</span>
							{/if}
						</div>
						<div class="text-xs font-semibold text-slate-500">unique reporters</div>
					</div>
					<div class="rounded-2xl bg-white p-4 shadow-sm ring-1 ring-slate-100">
						<div class="text-2xl font-extrabold text-navy-800 tabular-nums">
							{g.repeatReporters}
							{#if g.uniqueReporters > 0}
								<span class="text-sm font-bold text-slate-400">
									{Math.round((g.repeatReporters / g.uniqueReporters) * 100)}%
								</span>
							{/if}
						</div>
						<div class="text-xs font-semibold text-slate-500">repeat reporters (2+ outages)</div>
					</div>
					<div class="col-span-2 rounded-2xl bg-white p-4 shadow-sm ring-1 ring-slate-100 sm:col-span-1">
						<div class="text-2xl font-extrabold text-gold-600 tabular-nums">
							{g.medianMinutesToVerify === null ? '—' : formatMinutes(g.medianMinutesToVerify)}
						</div>
						<div class="text-xs font-semibold text-slate-500">
							median time to verify{g.verifiedMeasured > 0
								? ` (${g.verifiedMeasured} ${g.verifiedMeasured === 1 ? 'outage' : 'outages'})`
								: ''}
						</div>
					</div>
				</div>
				<div class="mt-3 rounded-2xl bg-white p-5 shadow-sm ring-1 ring-slate-100">
					<h2 class="text-sm font-extrabold tracking-wide text-navy-700 uppercase">
						How reporters found LightWatch
					</h2>
					<div class="mt-3 space-y-2.5">
						{#each g.byChannel as c (c.channel)}
							<div class="flex items-center gap-2" title={c.channel === 'unknown' ? 'Filed before tracking began, or sent without it' : undefined}>
								<span class="w-24 shrink-0 text-xs font-semibold {c.channel === 'unknown' ? 'text-slate-400' : 'text-slate-600'}">
									{CHANNEL_LABEL[c.channel] ?? c.channel}
								</span>
								<div class="h-3 flex-1 overflow-hidden rounded-full bg-slate-100">
									<div
										class="h-full rounded-full {c.channel === 'unknown' ? 'bg-slate-300' : 'bg-gold-400'}"
										style="width:{(c.count / maxChannel) * 100}%"
									></div>
								</div>
								<span class="w-9 text-right text-xs font-bold text-navy-800 tabular-nums">{c.count}</span>
							</div>
						{:else}
							<p class="text-sm text-slate-400">No reports in this period.</p>
						{/each}
					</div>
				</div>
			{:else if data.mode === 'supabase'}
				<p class="mt-3 rounded-2xl bg-amber-50 px-4 py-3 text-sm text-amber-800 ring-1 ring-amber-200">
					Reporter growth metrics are unavailable — apply migration
					<code class="font-mono">0018_growth_metrics.sql</code> to enable them.
				</p>
			{/if}

			<!-- Daily trend — spikes are storms, flat lines are peace. -->
			{@const dayTotals = data.history.daily.map(
				(d) => d.powerLoss + d.streetlight + d.applianceDamage
			)}
			{@const maxDaily = Math.max(1, ...dayTotals)}
			<div class="mt-3 rounded-2xl bg-white p-5 shadow-sm ring-1 ring-slate-100">
				<div class="flex items-center justify-between">
					<h2 class="text-sm font-extrabold tracking-wide text-navy-700 uppercase">
						Reports per day
					</h2>
					<span class="text-[11px] text-slate-400 tabular-nums">peak {maxDaily}/day</span>
				</div>
				<div class="mt-3 flex h-28 items-end gap-px">
					{#each data.history.daily as d, i (d.date)}
						{@const total = dayTotals[i]}
						<div
							class="flex-1 rounded-t {total > 0 ? 'bg-navy-600 hover:bg-gold-500' : 'bg-slate-100'}"
							style="height:{total > 0 ? Math.max(4, (total / maxDaily) * 100) : 2}%"
							title="{formatDay(d.date)} — {total} {total === 1 ? 'report' : 'reports'}"
						></div>
					{/each}
				</div>
				<div class="mt-1.5 flex justify-between text-[11px] text-slate-400">
					<span>{formatDay(data.history.daily[0]?.date ?? '')}</span>
					<span>{formatDay(data.history.daily.at(-1)?.date ?? '')}</span>
				</div>
			</div>

			<!-- Hardest-hit areas this period -->
			{#if data.history.topAreas.length > 0}
				<div class="mt-3 overflow-x-auto rounded-2xl bg-white shadow-sm ring-1 ring-slate-100">
					<div class="px-5 pt-5">
						<h2 class="text-sm font-extrabold tracking-wide text-navy-700 uppercase">
							Most affected areas
						</h2>
					</div>
					<table class="mt-2 w-full min-w-[520px] text-sm">
						<thead>
							<tr class="border-b border-slate-100 text-left text-[11px] font-bold text-slate-400 uppercase">
								<th class="px-5 py-2">#</th>
								<th class="px-4 py-2">Area</th>
								<th class="px-4 py-2 text-right">Reports</th>
								<th class="px-4 py-2 text-right">Verified outages</th>
								<th class="px-4 py-2 text-right">Last report</th>
							</tr>
						</thead>
						<tbody>
							{#each data.history.topAreas as a, i (a.island + a.area)}
								<tr class="border-b border-slate-50 last:border-b-0">
									<td class="px-5 py-2 text-xs font-bold text-slate-400 tabular-nums">{i + 1}</td>
									<td class="px-4 py-2">
										<span class="font-semibold text-navy-800">{a.area}</span>
										<span class="ml-1 text-xs text-slate-400">{a.island}</span>
									</td>
									<td class="px-4 py-2 text-right font-bold text-navy-800 tabular-nums">{a.reports}</td>
									<td class="px-4 py-2 text-right tabular-nums {a.verifiedEvents > 0 ? 'font-bold text-gold-600' : 'text-slate-400'}">
										{a.verifiedEvents}
									</td>
									<td class="px-4 py-2 text-right text-xs text-slate-400">
										{a.lastReportAt ? timeAgo(a.lastReportAt) : '—'}
									</td>
								</tr>
							{/each}
						</tbody>
					</table>
				</div>
			{/if}

			<div class="mt-3 grid gap-3 md:grid-cols-2">
				<div class="rounded-2xl bg-white p-5 shadow-sm ring-1 ring-slate-100">
					<h2 class="text-sm font-extrabold tracking-wide text-navy-700 uppercase">
						Reports by channel
					</h2>
					<div class="mt-3 space-y-2.5">
						{#each data.analytics.bySource as s (s.source)}
							<div class="flex items-center gap-2">
								<span class="w-20 shrink-0 text-xs font-semibold text-slate-600">
									{SOURCE_LABEL[s.source] ?? s.source}
								</span>
								<div class="h-3 flex-1 overflow-hidden rounded-full bg-slate-100">
									<div
										class="h-full rounded-full bg-navy-600"
										style="width:{(s.count / maxSource) * 100}%"
									></div>
								</div>
								<span class="w-9 text-right text-xs font-bold text-navy-800 tabular-nums">{s.count}</span>
							</div>
						{:else}
							<p class="text-sm text-slate-400">No reports in this period.</p>
						{/each}
					</div>
				</div>
				<div class="rounded-2xl bg-white p-5 shadow-sm ring-1 ring-slate-100">
					<h2 class="text-sm font-extrabold tracking-wide text-navy-700 uppercase">
						Moderation &amp; alerts
					</h2>
					<dl class="mt-3 space-y-2 text-sm">
						<div class="flex items-center justify-between">
							<dt class="text-slate-600">Flagged reports</dt>
							<dd class="font-bold text-navy-800 tabular-nums">{data.analytics.flagged}</dd>
						</div>
						<div class="flex items-center justify-between">
							<dt class="text-slate-600">Hidden reports</dt>
							<dd class="font-bold text-navy-800 tabular-nums">{data.analytics.hidden}</dd>
						</div>
						<div class="flex items-center justify-between">
							<dt class="text-slate-600">WhatsApp alerts delivered</dt>
							<dd class="font-bold text-navy-800 tabular-nums">{data.analytics.alertsSent}</dd>
						</div>
						<div class="flex items-center justify-between">
							<dt class="text-slate-600">Alerts pending</dt>
							<dd class="font-bold tabular-nums {data.analytics.alertsPending > 0 ? 'text-amber-600' : 'text-navy-800'}">
								{data.analytics.alertsPending}
							</dd>
						</div>
						<div class="flex items-center justify-between">
							<dt class="text-slate-600">Median verified outage</dt>
							<dd class="font-bold text-navy-800 tabular-nums">
								{data.history.medianOutageHours === null
									? '—'
									: `~${data.history.medianOutageHours < 24
											? data.history.medianOutageHours.toFixed(1) + ' h'
											: (data.history.medianOutageHours / 24).toFixed(1) + ' days'}`}
							</dd>
						</div>
					</dl>
				</div>
			</div>

			<p class="mt-3 text-[11px] text-slate-400">
				CSV exports contain no personal data: no session ids or phone numbers, coordinates rounded
				to ~110 m, and descriptions already have phone numbers redacted. The printable report opens
				in a new tab — use your browser's Print → Save as PDF.
			</p>
		{:else if tab === 'alerts'}
			<div class="mt-4 grid gap-3 sm:grid-cols-3">
				<div class="rounded-2xl bg-white p-4 shadow-sm ring-1 ring-slate-100">
					<div class="text-2xl font-extrabold text-navy-800">{data.followers.length}</div>
					<div class="text-xs font-semibold text-slate-500">
						{data.followers.length === 1 ? 'follower' : 'followers'}
					</div>
				</div>
				<div class="rounded-2xl bg-white p-4 shadow-sm ring-1 ring-slate-100">
					<div class="text-2xl font-extrabold text-navy-800">{followedAreaCount}</div>
					<div class="text-xs font-semibold text-slate-500">
						{followedAreaCount === 1 ? 'area followed' : 'areas followed'}
					</div>
				</div>
				<div class="rounded-2xl bg-white p-4 shadow-sm ring-1 {pendingAlertCount > 0 ? 'ring-amber-200' : 'ring-slate-100'}">
					<div class="text-2xl font-extrabold {pendingAlertCount > 0 ? 'text-amber-600' : 'text-navy-800'}">
						{pendingAlertCount}
					</div>
					<div class="text-xs font-semibold text-slate-500">pending alerts</div>
					{#if pendingAlertCount > 0}
						<form method="POST" action="?/alertsDrain" use:enhance class="mt-2">
							<button class="rounded-lg bg-amber-500 px-2.5 py-1 text-[11px] font-bold text-white hover:bg-amber-600">
								Send pending now
							</button>
						</form>
					{/if}
				</div>
			</div>
			<p class="mt-2 text-[11px] text-slate-400">
				Alerts normally send themselves within seconds of a cluster changing status. A growing
				pending count means WhatsApp sends are failing — check the server logs.
			</p>

			<div class="mt-6 flex flex-wrap items-center justify-between gap-2">
				<h2 class="text-sm font-extrabold tracking-wide text-navy-700 uppercase">
					Followers by area
				</h2>
				{#if data.followers.length > 0}
					<input
						type="search"
						placeholder="Search area or number…"
						bind:value={followerSearch}
						class="w-full max-w-[240px] rounded-lg border-slate-200 py-1.5 text-xs text-slate-700 focus:border-gold-400 focus:ring-gold-400"
					/>
				{/if}
			</div>
			{#if data.followers.length === 0}
				<p class="mt-3 text-sm text-slate-400">
					No one is following an area yet. Reporters are offered updates after filing via
					WhatsApp.
				</p>
			{:else if followerGroups.length === 0}
				<p class="mt-3 text-sm text-slate-400">No followers match “{followerSearch}”.</p>
			{:else}
				<div class="mt-3 overflow-hidden rounded-2xl bg-white shadow-sm ring-1 ring-slate-100">
					{#each followerGroups as group (group.key)}
						{@const open = expandedAreas[group.key] || followerSearch.trim() !== ''}
						<div class="border-b border-slate-50 last:border-b-0">
							<button
								class="flex w-full flex-wrap items-center gap-x-3 gap-y-1 px-4 py-3 text-left hover:bg-slate-50"
								onclick={() => (expandedAreas[group.key] = !open)}
								aria-expanded={open}
							>
								<span class="text-xs text-slate-400 transition-transform {open ? 'rotate-90' : ''}">▶</span>
								<span class="min-w-0 flex-1">
									<span class="font-bold text-navy-800">{group.area}</span>
									<span class="ml-1 text-xs text-slate-500">{group.island}</span>
								</span>
								<span class="flex shrink-0 items-center gap-1.5">
									{#if group.whatsapp > 0}
										<span class="rounded-full bg-green-50 px-2 py-0.5 text-[11px] font-bold text-green-700 ring-1 ring-green-200">
											{group.whatsapp} WhatsApp
										</span>
									{/if}
									{#if group.push > 0}
										<span class="rounded-full bg-sky-50 px-2 py-0.5 text-[11px] font-bold text-sky-700 ring-1 ring-sky-200">
											{group.push} push
										</span>
									{/if}
									<span class="text-[11px] text-slate-400">newest {timeAgo(group.newestAt)}</span>
								</span>
							</button>
							{#if open}
								<div class="border-t border-slate-50 bg-slate-50/50">
									{#each group.members as follower (follower.id)}
										<div class="flex items-center gap-3 px-4 py-2 pl-11">
											{#if followerChannel(follower.phone) === 'push'}
												<span class="w-20 shrink-0 rounded bg-sky-100 px-1.5 py-0.5 text-center text-[10px] font-bold text-sky-700">
													WEB PUSH
												</span>
											{:else}
												<span class="w-20 shrink-0 rounded bg-green-100 px-1.5 py-0.5 text-center text-[10px] font-bold text-green-700">
													WHATSAPP
												</span>
											{/if}
											<span class="min-w-0 flex-1 truncate font-mono text-xs text-navy-800" title={follower.phone}>
												{followerLabel(follower.phone)}
											</span>
											<span class="shrink-0 text-[11px] text-slate-400">{timeAgo(follower.createdAt)}</span>
											<form method="POST" action="?/unfollow" use:enhance class="shrink-0">
												<input type="hidden" name="id" value={follower.id} />
												<button class="rounded-lg bg-red-50 px-2.5 py-1 text-[11px] font-bold text-red-600 ring-1 ring-red-200 hover:bg-red-100">
													Remove
												</button>
											</form>
										</div>
									{/each}
								</div>
							{/if}
						</div>
					{/each}
				</div>
			{/if}

			<h2 class="mt-6 text-sm font-extrabold tracking-wide text-navy-700 uppercase">
				Recent alerts
			</h2>
			{#if data.alerts.length === 0}
				<p class="mt-3 text-sm text-slate-400">
					No alerts yet. They appear here when a followed area's cluster is verified, looks
					restored, or is resolved.
				</p>
			{:else}
				<div class="mt-3 overflow-x-auto rounded-2xl bg-white shadow-sm ring-1 ring-slate-100">
					<table class="w-full min-w-[560px] text-sm">
						<thead>
							<tr class="border-b border-slate-100 text-left text-[11px] font-bold text-slate-400 uppercase">
								<th class="px-4 py-2.5">Alert</th>
								<th class="px-4 py-2.5">Area</th>
								<th class="px-4 py-2.5">To</th>
								<th class="px-4 py-2.5">Queued</th>
								<th class="px-4 py-2.5">Status</th>
							</tr>
						</thead>
						<tbody>
							{#each data.alerts as alert (alert.id)}
								<tr class="border-b border-slate-50">
									<td class="px-4 py-2.5">
										<span class="rounded-full px-2 py-0.5 text-[11px] font-bold {ALERT_KIND_META[alert.kind]?.classes ?? 'bg-slate-100 text-slate-600'}">
											{ALERT_KIND_META[alert.kind]?.label ?? alert.kind}
										</span>
									</td>
									<td class="px-4 py-2.5 font-semibold text-navy-800">{alert.area}, {alert.island}</td>
									<td class="px-4 py-2.5 font-mono text-xs text-slate-500">{alert.phone}</td>
									<td class="px-4 py-2.5 text-xs text-slate-400">{timeAgo(alert.createdAt)}</td>
									<td class="px-4 py-2.5">
										{#if alert.sentAt === null}
											<span class="rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-bold text-amber-700">PENDING</span>
										{:else}
											<span class="rounded-full bg-green-100 px-2 py-0.5 text-[11px] font-bold text-green-700">SENT</span>
										{/if}
									</td>
								</tr>
							{/each}
						</tbody>
					</table>
				</div>
			{/if}
		{/if}
	{/if}
</div>
