<script lang="ts">
	/**
	 * Address picker for the report form.
	 *
	 * Two sources, in this order:
	 *  1. the built-in settlement list, matched on the device — instant, free,
	 *     and works with no signal, which is the state a lot of reporters are in
	 *  2. street-level results from whichever geocoder is configured, fetched
	 *     debounced and restricted to The Bahamas server-side
	 *
	 * Nothing here can block a report. If the search finds nothing the picker
	 * offers the location button, and whatever was typed is still accepted as
	 * the area — being unable to file during an outage is the worst outcome
	 * available, worse than an unfamiliar area name.
	 */
	import { searchLocalPlaces } from '$lib/placeSearch';
	import type { PlaceSuggestion } from '$lib/types';

	interface Props {
		island: string;
		text: string;
		selected: PlaceSuggestion | null;
		locating: boolean;
		onuselocation: () => void;
		onselect: (suggestion: PlaceSuggestion) => void;
		oncleared: () => void;
	}

	let {
		island = $bindable(),
		text = $bindable(),
		selected = $bindable(),
		locating,
		onuselocation,
		onselect,
		oncleared
	}: Props = $props();

	const MIN_REMOTE_LEN = 3;
	const DEBOUNCE_MS = 300;

	let remote = $state<PlaceSuggestion[]>([]);
	let searching = $state(false);
	let open = $state(false);
	let active = $state(-1);
	let inputEl = $state<HTMLInputElement | null>(null);

	const local = $derived(searchLocalPlaces(text, island || null));

	/** Local first, then any street results the local list didn't already cover. */
	const options = $derived.by(() => {
		const seen = new Set(local.map((s) => `${s.island}|${s.area}|${s.label}`));
		const extra = remote.filter((s) => !seen.has(`${s.island}|${s.area}|${s.label}`));
		return [...local, ...extra].slice(0, 8);
	});

	const noMatches = $derived(
		text.trim().length >= MIN_REMOTE_LEN && !searching && options.length === 0
	);

	// Debounced street-level lookup. The local list has already rendered by the
	// time this fires, so the field never feels like it's waiting on a network.
	$effect(() => {
		const query = text.trim();
		const forIsland = island;
		if (query.length < MIN_REMOTE_LEN) {
			remote = [];
			searching = false;
			return;
		}
		searching = true;
		const controller = new AbortController();
		const timer = setTimeout(async () => {
			try {
				const params = new URLSearchParams({ q: query });
				if (forIsland) params.set('island', forIsland);
				const res = await fetch(`/api/geocode?${params}`, { signal: controller.signal });
				const body = await res.json();
				remote = Array.isArray(body.suggestions) ? body.suggestions : [];
			} catch {
				// Offline or the provider is unreachable — the local list stands.
				remote = [];
			} finally {
				searching = false;
			}
		}, DEBOUNCE_MS);
		return () => {
			clearTimeout(timer);
			controller.abort();
			searching = false;
		};
	});

	function choose(suggestion: PlaceSuggestion): void {
		selected = suggestion;
		text = suggestion.label;
		island = suggestion.island;
		open = false;
		active = -1;
		onselect(suggestion);
	}

	function onInput(): void {
		// Editing after a pick means the pin no longer matches the text. Telling
		// the parent matters: it holds the coordinate, and leaving the old
		// suggestion's pin attached to a newly-typed area would file the report
		// at the previous address under the new name.
		if (selected) {
			selected = null;
			oncleared();
		}
		open = true;
		active = -1;
	}

	function onKeydown(e: KeyboardEvent): void {
		if (e.key === 'Escape') {
			open = false;
			return;
		}
		if (!open && (e.key === 'ArrowDown' || e.key === 'ArrowUp')) {
			open = true;
			return;
		}
		if (e.key === 'ArrowDown') {
			e.preventDefault();
			active = Math.min(active + 1, options.length - 1);
		} else if (e.key === 'ArrowUp') {
			e.preventDefault();
			active = Math.max(active - 1, 0);
		} else if (e.key === 'Enter' && active >= 0 && options[active]) {
			e.preventDefault();
			choose(options[active]);
		}
	}
</script>

<div class="relative">
	<label class="block">
		<span class="mb-1 block text-xs font-semibold text-slate-500">
			Street or neighbourhood
		</span>
		<input
			bind:this={inputEl}
			type="text"
			role="combobox"
			aria-expanded={open && options.length > 0}
			aria-controls="place-options"
			aria-autocomplete="list"
			autocomplete="off"
			bind:value={text}
			oninput={onInput}
			onfocus={() => (open = true)}
			onblur={() => setTimeout(() => (open = false), 150)}
			onkeydown={onKeydown}
			disabled={!island}
			maxlength="80"
			placeholder={island ? 'Start typing your street or area…' : 'Choose an island first'}
			class="w-full rounded-xl border-slate-200 text-sm focus:border-gold-400 focus:ring-gold-400 disabled:bg-slate-50"
		/>
	</label>

	{#if selected}
		<p class="mt-1 text-[11px] text-slate-500">
			📍 Pinned at <b>{selected.label}</b> — grouped with reports in
			<b>{selected.area}</b>.
		</p>
	{:else if text.trim().length > 0 && (!open || noMatches)}
		<!-- Only once they've settled on free text: showing this on every keystroke
		     reads as a warning about a half-typed word. -->
		<p class="mt-1 text-[11px] text-slate-400">
			We'll file this under <b>{text.trim()}</b>. Pick a suggestion or use your location for an
			accurate pin.
		</p>
	{/if}

	{#if open && (options.length > 0 || noMatches)}
		<ul
			id="place-options"
			role="listbox"
			class="absolute z-20 mt-1 max-h-64 w-full overflow-auto rounded-xl bg-white py-1 shadow-lg ring-1 ring-slate-200"
		>
			{#each options as option, i (`${option.island}|${option.label}`)}
				<li>
					<button
						type="button"
						role="option"
						aria-selected={i === active}
						class="flex w-full items-baseline gap-2 px-3 py-2 text-left text-sm hover:bg-slate-50 {i ===
						active
							? 'bg-slate-50'
							: ''}"
						onclick={() => choose(option)}
					>
						<span class="truncate text-navy-800">{option.label}</span>
						{#if option.kind === 'local'}
							<span class="ml-auto shrink-0 text-[10px] font-bold text-slate-400">AREA</span>
						{:else}
							<span class="ml-auto shrink-0 text-[10px] text-slate-400">{option.area}</span>
						{/if}
					</button>
				</li>
			{/each}

			{#if noMatches}
				<li class="px-3 py-2.5">
					<p class="text-xs text-slate-500">
						No match for "<b>{text.trim()}</b>" in The Bahamas.
					</p>
					<button
						type="button"
						class="mt-2 w-full rounded-lg bg-navy-700 px-3 py-2 text-xs font-bold text-white hover:bg-navy-600 disabled:opacity-50"
						disabled={locating}
						onclick={onuselocation}
					>
						{locating ? 'Locating…' : '📍 Use my location instead'}
					</button>
					<p class="mt-1.5 text-[11px] text-slate-400">
						Or keep what you typed — we'll file the report under that name.
					</p>
				</li>
			{/if}
		</ul>
	{/if}
</div>
