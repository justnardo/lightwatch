<script lang="ts">
	import Seo from '$lib/components/Seo.svelte';
</script>

<Seo
	title="About LightWatch242 — community outage reporting for The Bahamas"
	description="LightWatch242 is a free, community-powered platform for reporting power outages and broken streetlights across The Bahamas, built by First Glance Bahamas."
/>

<div class="mx-auto max-w-2xl px-4 py-8">
	<div class="flex items-center gap-3">
		<img src="/logo.png" alt="LightWatch242 logo" class="h-14 w-14 object-contain" />
		<div>
			<h1 class="text-2xl font-extrabold text-navy-800">About LightWatch242</h1>
			<p class="text-sm text-slate-500">A community record for The Bahamas' grid.</p>
		</div>
	</div>

	<div class="mt-6">
		<p class="text-base leading-relaxed text-slate-700">
			LightWatch242 helps Bahamians report and track power outages, broken streetlights,
			low-voltage problems, and outage-related appliance damage — through WhatsApp and the web.
			When several different people report the same kind of issue in the same area, it becomes a
			<strong>verified outage cluster</strong> on the public map, so everyone can see what's really
			happening across New Providence and the Family Islands.
		</p>

		<h2 class="mt-8 text-lg font-extrabold text-navy-800">How verification works</h2>
		<ol class="mt-2 space-y-2 text-sm leading-relaxed text-slate-700">
			<li>
				<strong>1. Someone reports an issue</strong> — via WhatsApp or the
				<a href="/report" class="underline">web form</a>. It appears on the map as a single,
				unverified report with an approximate location.
			</li>
			<li>
				<strong>2. Neighbours confirm it</strong> — related symptoms (outage, flickering, low
				voltage) in the same area count together as one signal.
			</li>
			<li>
				<strong>3. The cluster verifies</strong> — once <strong>3 or more different people</strong>
				report within the same window, the area pulses on the map as a verified cluster. One person
				submitting repeatedly doesn't count as three.
			</li>
			<li>
				<strong>4. It resolves</strong> — when reports stop or the community confirms restoration,
				the cluster winds down and joins the historical record.
			</li>
		</ol>

		<h2 class="mt-8 text-lg font-extrabold text-navy-800">What LightWatch is — and isn't</h2>
		<div class="mt-2 rounded-xl bg-navy-50 p-4 text-sm leading-relaxed text-navy-900 ring-1 ring-navy-100">
			<p>
				LightWatch242 is an <strong>independent community platform</strong>. It is
				<strong>not affiliated</strong> with Bahamas Power and Light (BPL) or any official utility
				provider, and it is not an emergency service.
			</p>
			<p class="mt-2">
				⚠️ For downed power lines, electrical fires, or any emergency, call
				<strong>BPL at 302-1800</strong> or <strong>emergency services at 919</strong> first.
			</p>
		</div>
		<p class="mt-3 text-sm leading-relaxed text-slate-700">
			We don't editorialize and we don't assign blame. LightWatch publishes what the community
			reports — verified, timestamped, and by area — and lets the facts speak. Reports shown on the
			platform are community-submitted and may require verification.
		</p>

		<h2 class="mt-8 text-lg font-extrabold text-navy-800">Appliance damage</h2>
		<p class="mt-2 text-sm leading-relaxed text-slate-700">
			If an outage or surge damaged your appliances, report it here and keep everything — the
			appliance, receipts, photos, repair estimates. Don't discard damaged equipment before
			inspection. When a verified outage cluster exists for your area and time, your report is
			linked to it, which strengthens any claim you choose to file through BPL's own published
			claims process. A guided claim-packet helper is coming in a future update.
		</p>

		<h2 class="mt-8 text-lg font-extrabold text-navy-800">Who builds this</h2>
		<p class="mt-2 text-sm leading-relaxed text-slate-700">
			LightWatch242 is built by <strong>First Glance Bahamas</strong> as part of a wider
			civic-tech effort for The Bahamas. Questions, corrections, or partnership ideas are welcome.
		</p>
	</div>

	<div class="mt-8 flex gap-2">
		<a
			href="/report"
			class="rounded-xl bg-gold-400 px-5 py-2.5 text-sm font-extrabold text-navy-900 hover:bg-gold-300"
		>
			⚡ Report an issue
		</a>
		<a
			href="/"
			class="rounded-xl bg-navy-700 px-5 py-2.5 text-sm font-bold text-white hover:bg-navy-600"
		>
			View the live map
		</a>
	</div>
</div>
