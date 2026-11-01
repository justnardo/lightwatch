<script lang="ts">
	import { currentAttribution } from '$lib/attribution';
	import { markConfirmed } from '$lib/confirmed';
	import IssueIcon from '$lib/components/IssueIcon.svelte';
	import Seo from '$lib/components/Seo.svelte';
	import ShareButtons from '$lib/components/ShareButtons.svelte';
	import { flushQueuedReports, pendingReportCount, queueReport } from '$lib/offlineQueue';
	import PlacePicker from '$lib/components/PlacePicker.svelte';
	import {
		AREA_MISMATCH_KM,
		AREA_SUGGEST_MAX_KM,
		ISLANDS,
		ISSUE_TYPES,
		RESTORED_PREFIX,
		areaCoords,
		areasForIsland,
		distanceKm,
		knownArea,
		nearestArea,
		nearestIsland,
		preciseCoord
	} from '$lib/constants';
	import { FAMILY_ICON_COLOR } from '$lib/icons';
	import { areaPath } from '$lib/slug';
	import type { IssueType, OutageEvent, PlaceSuggestion } from '$lib/types';
	import { page } from '$app/state';

	type Step = 'form' | 'sending' | 'done';

	// Area pages deep-link here with ?island=&area= so the form arrives
	// pre-filled. Unknown island values are ignored rather than trusted.
	const prefillIsland = page.url.searchParams.get('island') ?? '';
	const prefillArea = page.url.searchParams.get('area') ?? '';

	let step = $state<Step>('form');
	let issueType = $state<IssueType | null>(null);
	const startIsland = (ISLANDS as readonly string[]).includes(prefillIsland) ? prefillIsland : '';
	let island = $state(startIsland);
	// Only a real area OF THAT ISLAND survives the prefill — a hand-edited
	// ?area= can't smuggle another island's neighbourhood into the form.
	let placeText = $state(startIsland ? (knownArea(startIsland, prefillArea) ?? '') : '');
	/** Set when a suggestion is picked; null while the text is free-typed. */
	let place = $state<PlaceSuggestion | null>(null);
	/** Sentinel for "none of these — let me type it". */
	const OTHER_AREA = '__other__';
	/**
	 * What the reporter chose when correcting the area, or '' while they're happy
	 * with the guess. Reset whenever a new place is picked.
	 */
	let areaChoice = $state('');
	let areaTyped = $state('');

	/**
	 * The area actually submitted — the coarse settlement, never the street. Areas
	 * are the clustering key, so a street address here would give every reporter a
	 * cluster of one and nothing would ever reach verified.
	 *
	 * When a street is picked the area is only ever a GUESS: no dataset divides
	 * Nassau into neighbourhoods, so it comes either from a geocoder whose entire
	 * Bahamian neighbourhood vocabulary is a handful of stray points, or from
	 * nearest-of-our-own-centroids, which is a Voronoi cell rather than a real
	 * boundary. The reporter is standing in the place and is the better authority,
	 * so their correction always wins.
	 */
	const area = $derived(
		areaChoice === OTHER_AREA
			? areaTyped.trim()
			: areaChoice || (place ? place.area : placeText.trim())
	);

	let stillOut = $state(true);
	let description = $state('');
	let photoDataUrl = $state<string | null>(null);
	let photoError = $state('');
	let coords = $state<{ lat: number; lng: number } | null>(null);
	/** True while `coords` came from a picked suggestion rather than the device. */
	let coordsFromPlace = $state(false);

	/**
	 * Areas to offer as corrections: the guess first, then the nearest known
	 * settlements to the pin. Distance-ordered because the right answer is
	 * usually one the guess narrowly lost to — Acklins Street was labelled
	 * Englerston with Oakes Field and Grants Town within 90 m of each other.
	 */
	const areaOptions = $derived.by(() => {
		const picked = place;
		const at = coords;
		if (!picked || !at) return [];
		const near = areasForIsland(picked.island)
			.map((a) => {
				const c = areaCoords(picked.island, a);
				return c ? { a, km: distanceKm(at.lat, at.lng, c[0], c[1]) } : null;
			})
			.filter((x): x is { a: string; km: number } => x !== null)
			.sort((x, y) => x.km - y.km)
			.slice(0, 8)
			.map((x) => x.a);
		// The provider's own guess may be a name our list doesn't carry.
		return near.includes(picked.area) ? near : [picked.area, ...near];
	});
	/**
	 * Idempotency key for the report being composed. Minted once and reused by
	 * every retry — manual or from the offline queue — so a submission whose
	 * response was lost resolves to the report already stored instead of adding
	 * a second one that the map would count as another reporter. Cleared only
	 * when the form is reset for a genuinely new report.
	 */
	let attemptId: string | null = null;
	let locating = $state(false);
	let locationMsg = $state('');
	let error = $state('');
	let areaWarning = $state<{ typed: string; suggested: string } | null>(null);
	let resultEvent = $state<OutageEvent | null>(null);
	/** Set when the server absorbed this as a repeat of a report already filed. */
	let alreadyCounted = $state(false);
	let alreadyReportedAt = $state<string | null>(null);
	let queuedOffline = $state(false);
	let pendingQueued = $state(0);

	async function refreshPending(): Promise<void> {
		await flushQueuedReports();
		pendingQueued = await pendingReportCount();
	}

	$effect(() => {
		void refreshPending();
		const onOnline = () => void refreshPending();
		window.addEventListener('online', onOnline);
		return () => window.removeEventListener('online', onOnline);
	});

	// The mismatch warning is only meaningful for the island/coords it was
	// computed against — changing either (or editing the area, via oninput)
	// dismisses it rather than leaving a stale banner.
	$effect(() => {
		void island;
		void coords;
		areaWarning = null;
	});

	const issueEntries = Object.entries(ISSUE_TYPES) as [
		IssueType,
		(typeof ISSUE_TYPES)[IssueType]
	][];

	function useMyLocation(): void {
		if (!navigator.geolocation) {
			locationMsg = 'Location is not available on this device.';
			return;
		}
		locating = true;
		locationMsg = '';
		// If the reporter picks an island while the GPS fix is pending, the
		// late callback must not overwrite their explicit choice.
		const islandAtRequest = island;

		const onFix = (pos: GeolocationPosition): void => {
			// Kept to ~1 m: the device measured it, and a pin that names the wrong
			// street helps nobody. The public map rounds this to ~11 m on the way
			// out (see roundCoord), so the precision never reaches the public feed.
			coords = {
				lat: preciseCoord(pos.coords.latitude),
				lng: preciseCoord(pos.coords.longitude)
			};
			coordsFromPlace = false;
			locating = false;
			const guessed = nearestIsland(coords.lat, coords.lng);
			if (guessed && island === islandAtRequest) {
				// Island changed under us, so an area from the old island is stale.
				if (guessed !== island) {
					placeText = '';
					place = null;
				}
				island = guessed;
				let where = guessed;
				// Only ever fills a blank field — never overwrites what the reporter
				// typed or picked themselves.
				if (placeText.trim() === '') {
					const near = nearestArea(guessed, coords.lat, coords.lng);
					if (near && near.distanceKm <= AREA_SUGGEST_MAX_KM) {
						placeText = near.area;
						where = `${near.area}, ${guessed}`;
					}
				}
				locationMsg = `Location attached ✓ — looks like ${where}`;
			} else {
				locationMsg = 'Location attached ✓';
			}
		};

		const onFail = (): void => {
			locating = false;
			// Say what actually happens next. "The area name is enough" read as
			// reassurance, but the pin then lands on the middle of whichever area
			// is picked — which is only right if that area is genuinely theirs.
			locationMsg = 'Could not get your location — your report will be pinned to the middle of the area you pick.';
		};

		// A power cut takes the router down with it, so the coarse network-based
		// lookup this used to try first has nothing to reach and times out —
		// precisely during the outages the site exists for. Ask the GPS chip
		// directly, accept a fix taken in the last few minutes, and allow enough
		// time to answer; only then fall back to the network estimate.
		navigator.geolocation.getCurrentPosition(
			onFix,
			() =>
				navigator.geolocation.getCurrentPosition(onFix, onFail, {
					enableHighAccuracy: false,
					timeout: 10_000,
					maximumAge: 600_000
				}),
			{ enableHighAccuracy: true, timeout: 15_000, maximumAge: 300_000 }
		);
	}

	/**
	 * A picked suggestion is an explicit statement of where the outage is, so it
	 * sets the pin — overriding any earlier device fix, which may be stale or
	 * simply wherever the reporter happened to be standing.
	 */
	function onPlaceSelected(suggestion: PlaceSuggestion): void {
		coords = { lat: suggestion.latitude, lng: suggestion.longitude };
		coordsFromPlace = true;
		locationMsg = '';
		// A new street means a new guess; any correction made for the previous
		// one no longer applies.
		areaChoice = '';
		areaTyped = '';
	}

	/**
	 * The reporter edited the text away from the suggestion it was showing. Drop
	 * the pin that suggestion supplied, or the report files at the old address
	 * under the newly-typed area name — and for a custom area areaMismatch()
	 * can't catch it, because it only compares against known settlements.
	 *
	 * A device fix survives: that's the reporter's own position, not a guess
	 * attached to text they've since changed.
	 */
	function onPlaceCleared(): void {
		areaChoice = '';
		areaTyped = '';
		if (!coordsFromPlace) return;
		coords = null;
		coordsFromPlace = false;
	}

	function onPhotoChange(e: Event): void {
		photoError = '';
		const file = (e.target as HTMLInputElement).files?.[0];
		if (!file) return;
		if (!file.type.startsWith('image/')) {
			photoError = 'Please choose an image file.';
			return;
		}
		if (file.size > 2 * 1024 * 1024) {
			photoError = 'Photo must be under 2 MB.';
			return;
		}
		const reader = new FileReader();
		reader.onload = () => (photoDataUrl = reader.result as string);
		reader.readAsDataURL(file);
	}

	function buildDescription(): string | null {
		const restoredNote =
			!stillOut && issueType !== 'broken_streetlight' && issueType !== 'appliance_damage'
				? `${RESTORED_PREFIX} `
				: '';
		const text = (restoredNote + description.trim()).trim();
		return text.length > 0 ? text : null;
	}

	/**
	 * GPS-vs-selected-area sanity check: the map pin sits at the GPS fix while
	 * the label and cluster come from the selected area, so a mismatch puts a
	 * "Carmichael" dot in the middle of Englerston. Runs for every island now
	 * that each one has known settlement centroids.
	 */
	function areaMismatch(): { typed: string; suggested: string } | null {
		// An explicit correction is the reporter overruling our guess on purpose.
		// Warning them that it disagrees with the pin would be arguing with the
		// answer we just asked them for — and our own area centroids are exactly
		// the thing that can't be trusted here.
		if (areaChoice !== '') return null;
		if (!coords || !island) return null;
		const typed = knownArea(island, area);
		if (!typed) return null;
		const centroid = areaCoords(island, typed);
		if (!centroid) return null;
		if (distanceKm(coords.lat, coords.lng, centroid[0], centroid[1]) <= AREA_MISMATCH_KM) {
			return null;
		}
		const near = nearestArea(island, coords.lat, coords.lng);
		if (!near || near.area === typed || near.distanceKm > AREA_SUGGEST_MAX_KM) return null;
		return { typed, suggested: near.area };
	}

	async function submit(areaConfirmed = false): Promise<void> {
		error = '';
		if (!issueType) {
			error = 'Please choose what you are reporting.';
			return;
		}
		if (!island) {
			error = 'Please choose your island.';
			return;
		}
		if (!area.trim()) {
			error = 'Please tell us the area.';
			return;
		}
		if (!areaConfirmed) {
			const mismatch = areaMismatch();
			if (mismatch) {
				areaWarning = mismatch;
				return;
			}
		}
		areaWarning = null;
		step = 'sending';
		// Minted once per composed report, so a manual retry after an error and
		// the offline queue's own retry both carry the same key and the server
		// can tell "send this again" from "this is a second report".
		attemptId ??= crypto.randomUUID();
		const payload = {
			issueType,
			island,
			area: area.trim(),
			latitude: coords?.lat ?? null,
			longitude: coords?.lng ?? null,
			description: buildDescription(),
			photoUrls: photoDataUrl ? [photoDataUrl] : [],
			clientReportId: attemptId,
			attribution: currentAttribution()
		};
		let res: Response;
		try {
			res = await fetch('/api/reports', {
				method: 'POST',
				headers: { 'content-type': 'application/json' },
				body: JSON.stringify(payload)
			});
		} catch {
			// No connection — outages are exactly when signal is worst. Save the
			// report locally; it sends automatically when the connection returns.
			try {
				await queueReport(payload);
				pendingQueued = await pendingReportCount();
				queuedOffline = true;
				step = 'done';
			} catch {
				error = 'Could not reach the server. Please check your connection and try again.';
				step = 'form';
			}
			return;
		}
		try {
			const body = await res.json();
			if (!body.ok) {
				error = body.error ?? 'Something went wrong. Please try again.';
				step = 'form';
				return;
			}
			resultEvent = body.event;
			// The server absorbs a bare re-report of an area this session already
			// filed within the cluster window. That is deliberate — it is what
			// stops one person inflating a cluster — but the form used to show
			// "Report received" regardless, so an absorbed submission looked
			// identical to a new one and read as a report that vanished.
			alreadyCounted = body.alreadyCounted === true;
			alreadyReportedAt = typeof body.alreadyReportedAt === 'string' ? body.alreadyReportedAt : null;
			// Remember locally that this person is counted for this cluster, so
			// the map sidebar and area page offer "✓ already counted" instead of
			// a confirm button for their own report.
			if (resultEvent) markConfirmed(resultEvent.id);
			step = 'done';
		} catch {
			error = 'Something went wrong. Please try again.';
			step = 'form';
		}
	}

	// The share helpers append the live-map link, so this is plain text.
	const shareText = $derived(
		`I just reported ${issueType ? ISSUE_TYPES[issueType].label.toLowerCase() : 'an issue'} in ${area}, ${island} on LightWatch242 — add your report so the area gets verified:`
	);
</script>

<Seo
	title="Report a power outage or streetlight issue — LightWatch242"
	description="Report a power outage, flickering power, low voltage or a broken streetlight anywhere in The Bahamas. Takes 30 seconds, no account needed, and your exact location stays private."
/>

<div class="mx-auto max-w-xl px-4 py-6">
	{#if step === 'done' && queuedOffline}
		<div class="rounded-2xl bg-white p-6 text-center shadow-sm ring-1 ring-slate-100">
			<div class="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-sky-100 text-3xl">
				📡
			</div>
			<h1 class="mt-3 text-xl font-extrabold text-navy-800">You're offline — report saved</h1>
			<p class="mt-2 text-sm leading-relaxed text-slate-600">
				Your report for <b>{area}, {island}</b> is saved on this device and will be sent
				automatically as soon as your connection returns. No need to resubmit — just keep the app
				installed or revisit this page later.
			</p>
			{#if pendingQueued > 1}
				<p class="mt-2 text-xs text-slate-500">
					{pendingQueued} reports are waiting to send.
				</p>
			{/if}
			<div class="mt-5 grid gap-2">
				<button
					class="rounded-xl bg-navy-700 px-4 py-3 text-sm font-bold text-white hover:bg-navy-600"
					onclick={() => {
						step = 'form';
						issueType = null;
						island = '';
						placeText = '';
						place = null;
						areaChoice = '';
						areaTyped = '';
						// A genuinely new report, so it gets its own idempotency key.
						attemptId = null;
						description = '';
						photoDataUrl = null;
						coords = null;
						coordsFromPlace = false;
						locationMsg = '';
						areaWarning = null;
						resultEvent = null;
						alreadyCounted = false;
						alreadyReportedAt = null;
						queuedOffline = false;
					}}
				>
					Submit another report
				</button>
			</div>
		</div>
	{:else if step === 'done'}
		<div class="rounded-2xl bg-white p-6 text-center shadow-sm ring-1 ring-slate-100">
			<div
				class="mx-auto flex h-14 w-14 items-center justify-center rounded-full text-3xl {alreadyCounted
					? 'bg-sky-100'
					: 'bg-green-100'}"
			>
				{alreadyCounted ? '👍' : '✅'}
			</div>
			<h1 class="mt-3 text-xl font-extrabold text-navy-800">
				{alreadyCounted ? "You're already counted" : 'Report received — thank you!'}
			</h1>

			{#if alreadyCounted}
				<!--
					Nothing new was written: the server absorbed this because the same
					browser already reported this area inside the cluster window, which
					is what stops one person inflating a cluster. Saying so beats a
					generic success message that makes a real, already-filed report look
					like it disappeared.
				-->
				<p class="mt-2 text-sm leading-relaxed text-slate-600">
					You already reported <b>{area}</b>{alreadyReportedAt
						? ` at ${new Date(alreadyReportedAt).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}`
						: ''}, so we haven't added a second one — your report is already on the map and counted
					toward this area.
				</p>
				<p class="mt-2 text-xs leading-relaxed text-slate-500">
					Counting each person once is what makes a verified outage mean something. If something has
					<b>changed</b> — the power came back, or there's damage to describe — report again and add
					a note or photo, and that one will go through.
				</p>
			{:else if resultEvent && resultEvent.status === 'active'}
				<p class="mt-2 text-sm leading-relaxed text-slate-600">
					Your area <b>{resultEvent.area}</b> is now a
					<span class="font-bold text-gold-600">verified outage cluster</span> with
					{resultEvent.uniqueReporterCount} reporters. It's pulsing on the live map.
				</p>
			{:else if resultEvent}
				<p class="mt-2 text-sm leading-relaxed text-slate-600">
					{resultEvent.uniqueReporterCount === 1
						? 'You are the first to report this in your area.'
						: `${resultEvent.uniqueReporterCount} people have reported this so far.`}
					{3 - resultEvent.uniqueReporterCount > 0
						? `${3 - resultEvent.uniqueReporterCount} more ${3 - resultEvent.uniqueReporterCount === 1 ? 'report' : 'reports'} from neighbours will mark it as a verified outage.`
						: ''}
				</p>
			{:else}
				<p class="mt-2 text-sm leading-relaxed text-slate-600">
					Your report has been added to the community record.
				</p>
			{/if}

			<div class="mt-5 grid gap-2">
				<ShareButtons
					text={shareText}
					path={areaPath(island, area)}
					whatsappLabel="Share on WhatsApp — help your area get verified"
				/>
				<a
					href={areaPath(island, area)}
					class="rounded-xl bg-navy-700 px-4 py-3 text-sm font-bold text-white hover:bg-navy-600"
				>
					View the live status page for {area}
				</a>
				<a
					href="/"
					class="rounded-xl bg-white px-4 py-3 text-sm font-bold text-navy-700 ring-1 ring-navy-200 hover:bg-navy-50"
				>
					View the live map
				</a>
				<button
					class="text-sm font-semibold text-slate-500 hover:text-navy-700"
					onclick={() => {
						step = 'form';
						issueType = null;
						island = '';
						placeText = '';
						place = null;
						areaChoice = '';
						areaTyped = '';
						// A genuinely new report, so it gets its own idempotency key.
						attemptId = null;
						description = '';
						photoDataUrl = null;
						coords = null;
						coordsFromPlace = false;
						locationMsg = '';
						areaWarning = null;
						resultEvent = null;
						alreadyCounted = false;
						alreadyReportedAt = null;
					}}
				>
					Submit another report
				</button>
			</div>
		</div>
	{:else}
		<h1 class="text-2xl font-extrabold text-navy-800">Report an issue</h1>
		<p class="mt-1 text-sm text-slate-500">
			Takes about 30 seconds. No account needed — your exact location is never shown publicly.
		</p>

		{#if pendingQueued > 0}
			<p class="mt-3 rounded-lg bg-sky-50 px-3 py-2 text-xs leading-relaxed text-sky-900 ring-1 ring-sky-200">
				📡 {pendingQueued}
				{pendingQueued === 1 ? 'saved report is' : 'saved reports are'} waiting to send — they'll go
				out automatically when you're back online.
			</p>
		{/if}

		<!-- Issue type -->
		<h2 class="mt-5 mb-2 text-sm font-bold text-navy-700">What's happening?</h2>
		<div class="grid grid-cols-2 gap-2 sm:grid-cols-3" role="group" aria-label="Issue type">
			{#each issueEntries as [key, meta] (key)}
				<button
					aria-pressed={issueType === key}
					aria-label={meta.label}
					class="rounded-xl border-2 px-3 py-3 text-left transition-all {issueType === key
						? 'border-gold-400 bg-gold-50 shadow-sm'
						: 'border-slate-200 bg-white hover:border-navy-200'}"
					onclick={() => (issueType = key)}
				>
					<IssueIcon
						type={key}
						class="text-2xl"
						style="color:{FAMILY_ICON_COLOR[meta.family]}"
					/>
					<div class="mt-1 text-xs leading-tight font-bold text-navy-800">{meta.label}</div>
				</button>
			{/each}
		</div>

		{#if issueType === 'appliance_damage'}
			<p class="mt-2 rounded-lg bg-sky-50 px-3 py-2 text-xs leading-relaxed text-sky-900 ring-1 ring-sky-200">
				💡 Tell us what was damaged in the description below (e.g. “refrigerator”). Keep the
				appliance and any receipts — a guided claim helper is coming soon. If a verified outage is
				found in your area, your report is linked to it as supporting evidence.
			</p>
		{/if}

		<!-- Location -->
		<h2 class="mt-5 mb-2 text-sm font-bold text-navy-700">Where?</h2>
		<div class="grid gap-2 sm:grid-cols-2">
			<label class="block">
				<span class="mb-1 block text-xs font-semibold text-slate-500">Island</span>
				<select
					bind:value={island}
					onchange={(e) => {
						// A picked suggestion carries its own island, so switching away
						// invalidates both it and the pin it set. Free text is not tied to
						// any island's list and survives — the server's cross-island guard
						// still catches a name that belongs somewhere else.
						// Read the island off the event rather than the binding: this
						// listener and bind:value both fire on `change`, and the
						// binding is not guaranteed to have been applied yet.
						if (place && place.island !== e.currentTarget.value) {
							place = null;
							placeText = '';
							coords = null;
						}
						// An area correction is always scoped to one island's list, and
						// its panel only renders while a place is selected — so a
						// leftover correction would be both invisible and unreachable,
						// yet still beat anything typed afterwards. That either fails
						// the server's cross-island guard on every attempt with no
						// visible cause, or quietly files under the wrong island.
						areaChoice = '';
						areaTyped = '';
						areaWarning = null;
					}}
					class="w-full rounded-xl border-slate-200 text-sm focus:border-gold-400 focus:ring-gold-400 {island
						? ''
						: 'text-slate-400'}"
				>
					<option value="" disabled>Select your island</option>
					{#each ISLANDS as isl (isl)}
						<option value={isl}>{isl}</option>
					{/each}
				</select>
			</label>
			<PlacePicker
				bind:island
				bind:text={placeText}
				bind:selected={place}
				{locating}
				onuselocation={useMyLocation}
				onselect={onPlaceSelected}
				oncleared={onPlaceCleared}
			/>
		</div>

		{#if place && areaOptions.length > 0}
			<!--
				The street comes from a real address lookup; the AREA next to it is a
				guess, and a shaky one — nothing maps Nassau's neighbourhood
				boundaries, so it is either a geocoder's sparse gazetteer or our own
				nearest-centroid. Showing it as settled fact is how a report ends up
				filed somewhere the reporter has never lived. So: show the guess,
				say plainly that it is one, and let the person standing there fix it.
			-->
			<div class="mt-3 rounded-xl bg-amber-50 px-3 py-2.5 ring-1 ring-amber-200">
				<p class="text-xs leading-relaxed text-amber-900">
					Which area is this? We've guessed <b>{area || place.area}</b>, but our
					neighbourhood boundaries are rough — <b>please check it</b>. This is what groups your
					report with your neighbours'.
				</p>
				<select
					bind:value={areaChoice}
					class="mt-2 w-full rounded-lg border-amber-300 bg-white text-sm focus:border-gold-400 focus:ring-gold-400"
				>
					{#each areaOptions as a (a)}
						<option value={a === place.area ? '' : a}>
							{a}{a === place.area ? ' (our guess)' : ''}
						</option>
					{/each}
					<option value={OTHER_AREA}>Somewhere else — let me type it…</option>
				</select>
				{#if areaChoice === OTHER_AREA}
					<input
						type="text"
						bind:value={areaTyped}
						maxlength="80"
						placeholder="e.g. Englerston"
						class="mt-2 w-full rounded-lg border-amber-300 bg-white text-sm focus:border-gold-400 focus:ring-gold-400"
					/>
				{/if}
			</div>
		{/if}
		<div class="mt-2 flex items-center gap-3">
			<button
				class="rounded-lg bg-navy-50 px-3 py-1.5 text-xs font-bold text-navy-700 ring-1 ring-navy-100 hover:bg-navy-100 disabled:opacity-50"
				onclick={useMyLocation}
				disabled={locating}
			>
				{locating ? 'Locating…' : '📍 Use my location (optional)'}
			</button>
			{#if locationMsg}
				<span class="text-xs text-slate-500">{locationMsg}</span>
			{/if}
		</div>
		<p class="mt-1 text-[11px] text-slate-400">
			The public map rounds your report to about 11 m — the right block, never your exact address.
		</p>

		<!-- Status -->
		{#if issueType !== 'broken_streetlight' && issueType !== 'appliance_damage'}
			<h2 class="mt-5 mb-2 text-sm font-bold text-navy-700">Is the power still out?</h2>
			<div class="flex gap-2" role="group" aria-label="Is the power still out?">
				<button
					aria-pressed={stillOut}
					class="flex-1 rounded-xl border-2 px-3 py-2.5 text-sm font-bold transition-all {stillOut
						? 'border-gold-400 bg-gold-50 text-navy-900'
						: 'border-slate-200 bg-white text-slate-500'}"
					onclick={() => (stillOut = true)}
				>
					Yes, still out
				</button>
				<button
					aria-pressed={!stillOut}
					class="flex-1 rounded-xl border-2 px-3 py-2.5 text-sm font-bold transition-all {!stillOut
						? 'border-gold-400 bg-gold-50 text-navy-900'
						: 'border-slate-200 bg-white text-slate-500'}"
					onclick={() => (stillOut = false)}
				>
					It just came back
				</button>
			</div>
		{/if}

		<!-- Details -->
		<h2 class="mt-5 mb-2 text-sm font-bold text-navy-700">Anything else? (optional)</h2>
		<textarea
			bind:value={description}
			rows="3"
			maxlength="500"
			placeholder={issueType === 'appliance_damage'
				? 'e.g. Refrigerator stopped working after the surge last night'
				: 'e.g. Whole street is dark, transformer made a loud bang'}
			class="w-full rounded-xl border-slate-200 text-sm focus:border-gold-400 focus:ring-gold-400"
		></textarea>
		<p class="mt-1 text-[11px] text-slate-400">
			Reports are public — please don't include your house or apartment number, phone number, or
			other personal details.
		</p>

		<label class="mt-2 block">
			<span class="mb-1 block text-xs font-semibold text-slate-500">Add a photo (optional, max 2 MB)</span>
			<input
				type="file"
				accept="image/*"
				onchange={onPhotoChange}
				class="block w-full text-xs text-slate-500 file:mr-3 file:rounded-lg file:border-0 file:bg-navy-50 file:px-3 file:py-1.5 file:text-xs file:font-bold file:text-navy-700 hover:file:bg-navy-100"
			/>
		</label>
		{#if photoError}
			<p class="mt-1 text-xs font-semibold text-red-600">{photoError}</p>
		{/if}
		{#if photoDataUrl}
			<div class="mt-2 flex items-center gap-2">
				<img src={photoDataUrl} alt="Attached evidence" class="h-16 w-16 rounded-lg object-cover ring-1 ring-slate-200" />
				<button
					class="text-xs font-semibold text-red-500 hover:underline"
					onclick={() => (photoDataUrl = null)}
				>
					Remove
				</button>
			</div>
		{/if}

		{#if error}
			<p class="mt-4 rounded-lg bg-red-50 px-3 py-2 text-sm font-semibold text-red-700 ring-1 ring-red-200">
				{error}
			</p>
		{/if}

		{#if areaWarning}
			<div class="mt-4 rounded-lg bg-amber-50 px-3 py-2.5 ring-1 ring-amber-200">
				<p class="text-sm leading-relaxed text-amber-900">
					📍 Your attached location looks like <b>{areaWarning.suggested}</b>, but you entered
					<b>{areaWarning.typed}</b>. Which one is it?
				</p>
				<div class="mt-2 flex gap-2">
					<button
						class="flex-1 rounded-lg bg-navy-700 px-3 py-2 text-xs font-bold text-white hover:bg-navy-600"
						onclick={() => {
							// Always a listed settlement — it came from nearestArea().
							placeText = areaWarning!.suggested;
							place = null;
							submit(true);
						}}
					>
						Use {areaWarning.suggested}
					</button>
					<button
						class="flex-1 rounded-lg bg-white px-3 py-2 text-xs font-bold text-navy-700 ring-1 ring-navy-200 hover:bg-navy-50"
						onclick={() => submit(true)}
					>
						Keep {areaWarning.typed}
					</button>
				</div>
			</div>
		{/if}

		<button
			class="mt-5 w-full rounded-xl bg-gold-400 px-4 py-3.5 text-base font-extrabold text-navy-900 shadow-sm transition-colors hover:bg-gold-300 disabled:opacity-60"
			onclick={() => submit()}
			disabled={step === 'sending'}
		>
			{step === 'sending' ? 'Sending…' : 'Submit report'}
		</button>

		<p class="mt-3 text-center text-[11px] leading-relaxed text-slate-400">
			LightWatch242 is a community record, not BPL. For electrical emergencies call BPL (302-1800)
			or 919. By submitting you agree to our <a href="/privacy" class="underline">privacy notice</a>.
		</p>
	{/if}
</div>
