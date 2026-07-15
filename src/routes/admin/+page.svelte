<script lang="ts">
	import { enhance } from '$app/forms';
	import DemoBadge from '$lib/components/DemoBadge.svelte';
	import IssueIcon from '$lib/components/IssueIcon.svelte';
	import { EVENT_STATUS_META, ISSUE_TYPES, REPORT_STATUS_META } from '$lib/constants';
	import { timeAgo, timeUntil } from '$lib/format';
	import type { Report } from '$lib/types';

	let { data, form } = $props();

	let tab = $state<'queue' | 'clusters' | 'messages' | 'notices' | 'alerts' | 'analytics'>(
		'queue'
	);

	const SOURCE_LABEL: Record<string, string> = {
		whatsapp: 'WhatsApp',
		web: 'Web form',
		admin: 'Admin',
		api: 'API'
	};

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

	// Pagination — the queue and cluster lists can run to hundreds of rows
	// during a big event; pages are clamped so a shrinking list (e.g. after a
	// refresh) can never point past the end.
	const QUEUE_PAGE_SIZE = 25;
	const CLUSTER_PAGE_SIZE = 12;
	let queuePage = $state(0);
	let clusterPage = $state(0);
	const queuePageCount = $derived(
		data.authed ? Math.max(1, Math.ceil(data.reports.length / QUEUE_PAGE_SIZE)) : 1
	);
	const clusterPageCount = $derived(
		data.authed ? Math.max(1, Math.ceil(data.events.length / CLUSTER_PAGE_SIZE)) : 1
	);
	const queuePageSafe = $derived(Math.min(queuePage, queuePageCount - 1));
	const clusterPageSafe = $derived(Math.min(clusterPage, clusterPageCount - 1));
	const pagedReports = $derived(
		data.authed
			? data.reports.slice(queuePageSafe * QUEUE_PAGE_SIZE, (queuePageSafe + 1) * QUEUE_PAGE_SIZE)
			: []
	);
	const pagedEvents = $derived(
		data.authed
			? data.events.slice(
					clusterPageSafe * CLUSTER_PAGE_SIZE,
					(clusterPageSafe + 1) * CLUSTER_PAGE_SIZE
				)
			: []
	);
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

			{#if data.reports.length === 0}
				<p class="mt-8 text-center text-sm text-slate-400">No reports yet.</p>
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
			{@render pager(queuePageSafe, queuePageCount, data.reports.length, QUEUE_PAGE_SIZE, (n) => (queuePage = n))}
		{:else if tab === 'clusters'}
			<div class="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
				{#each pagedEvents as event (event.id)}
					{@const meta = EVENT_STATUS_META[event.status]}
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
				<p class="text-sm text-slate-500">Last 30 days of community activity.</p>
				<div class="flex flex-wrap items-center gap-2">
					<a
						href="/admin/report?days=30"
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
					<div class="text-2xl font-extrabold text-navy-800 tabular-nums">{data.analytics.followers}</div>
					<div class="text-xs font-semibold text-slate-500">area followers</div>
				</div>
			</div>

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

			<h2 class="mt-6 text-sm font-extrabold tracking-wide text-navy-700 uppercase">Followers</h2>
			{#if data.followers.length === 0}
				<p class="mt-3 text-sm text-slate-400">
					No one is following an area yet. Reporters are offered updates after filing via
					WhatsApp.
				</p>
			{:else}
				<div class="mt-3 overflow-x-auto rounded-2xl bg-white shadow-sm ring-1 ring-slate-100">
					<table class="w-full min-w-[560px] text-sm">
						<thead>
							<tr class="border-b border-slate-100 text-left text-[11px] font-bold text-slate-400 uppercase">
								<th class="px-4 py-2.5">Phone</th>
								<th class="px-4 py-2.5">Area</th>
								<th class="px-4 py-2.5">Island</th>
								<th class="px-4 py-2.5">Since</th>
								<th class="px-4 py-2.5"></th>
							</tr>
						</thead>
						<tbody>
							{#each data.followers as follower (follower.id)}
								<tr class="border-b border-slate-50">
									<td class="px-4 py-2.5 font-mono text-xs text-navy-800">{follower.phone}</td>
									<td class="px-4 py-2.5 font-semibold text-navy-800">{follower.area}</td>
									<td class="px-4 py-2.5 text-slate-500">{follower.island}</td>
									<td class="px-4 py-2.5 text-xs text-slate-400">{timeAgo(follower.createdAt)}</td>
									<td class="px-4 py-2.5 text-right">
										<form method="POST" action="?/unfollow" use:enhance>
											<input type="hidden" name="id" value={follower.id} />
											<button class="rounded-lg bg-red-50 px-2.5 py-1 text-[11px] font-bold text-red-600 ring-1 ring-red-200 hover:bg-red-100">
												Remove
											</button>
										</form>
									</td>
								</tr>
							{/each}
						</tbody>
					</table>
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
