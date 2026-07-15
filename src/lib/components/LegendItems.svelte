<!--
	The one map-marker key, shared by the on-map floating legend (Map.svelte)
	and the sidebar "Map legend" panel on the homepage — a single source so the
	two can never drift apart. Chip styles mirror the real markers drawn in
	Map.svelte's eventMarker(): keep them in sync with that function.
-->
<ul class="space-y-1.5 text-[12px] text-slate-600">
	<li class="flex items-center gap-2">
		<span class="flex h-4 w-4 shrink-0 items-center justify-center rounded-full border-2 border-white bg-gold-400 text-[8px] text-white shadow ring-2 ring-gold-400">📌</span>
		<span><b class="text-navy-700">Confirmed ongoing</b> — moderator</span>
	</li>
	<li class="flex items-center gap-2">
		<span class="flex h-4 w-4 shrink-0 items-center justify-center rounded-full border-2 border-white bg-gold-400 text-[8px] font-extrabold text-white shadow ring-1 ring-gold-300">3</span>
		<span><b class="text-navy-700">Verified outage</b> — 3+ reporters, pulses live</span>
	</li>
	<li class="flex items-center gap-2">
		<span class="h-3.5 w-3.5 shrink-0 rounded-full border-2 border-white bg-gold-400 shadow"></span>
		<span><b class="text-navy-700">Gathering reports</b></span>
	</li>
	<li class="flex items-center gap-2">
		<span class="h-3.5 w-3.5 shrink-0 rounded-full border-2 border-dashed border-gold-400 bg-white opacity-80"></span>
		<span><b class="text-navy-700">Possibly restored</b> — may be back</span>
	</li>
	<li class="flex items-center gap-2">
		<span class="flex h-3.5 w-3.5 shrink-0 items-center justify-center rounded-full border-2 border-white bg-green-600 text-[7px] font-extrabold text-white opacity-60">✓</span>
		<span><b class="text-navy-700">Resolved</b></span>
	</li>
	<li class="flex items-center gap-2">
		<span class="ml-0.5 h-2.5 w-2.5 shrink-0 rounded-full border border-white bg-gold-400 shadow"></span>
		<span><b class="text-navy-700">Single report</b> — location approximate</span>
	</li>
</ul>
<div class="mt-2 border-t border-slate-100 pt-2 text-[11px] text-slate-500">
	<span class="font-bold text-gold-600">●</span> Power
	<span class="ml-2 font-bold text-sky-bright">●</span> Streetlight
</div>
