<script lang="ts">
	const faqs = [
		{
			q: 'What is LightWatch242?',
			a: 'A free, community-powered platform for reporting and tracking power outages, broken streetlights, low-voltage problems, and outage-related appliance damage across The Bahamas. Reports appear on a live public map, and areas with multiple reporters become verified outage clusters.'
		},
		{
			q: 'Is LightWatch242 part of BPL or the government?',
			a: 'No. LightWatch242 is an independent community platform built by First Glance Bahamas. It is not affiliated with Bahamas Power and Light or any official utility provider. Reporting here does not replace contacting BPL — for emergencies like downed lines or electrical fires, call BPL at 302-1800 or 919 first.'
		},
		{
			q: 'How does a report become a "verified outage"?',
			a: 'When 3 or more different people report the same kind of issue (for power problems: outage, power going on & off, flickering, or low voltage all count together) in the same area within a few hours, the area is promoted to a verified cluster and pulses on the map. One person submitting many times still counts as one reporter, so clusters can\'t be faked.'
		},
		{
			q: 'The power keeps going off and coming back on — which type do I pick?',
			a: 'Pick "Power Going On & Off". Use "Power Outage" when the power is off and staying off, and "Flickering Power" when the power stays on but the lights dim or pulse. On-and-off cycling is worth reporting even if the power is on right now — repeated cuts are hard on fridges, ACs, and electronics, and your report helps show the pattern in your area. Either way it counts toward the same cluster as your neighbours\' outage reports.'
		},
		{
			q: 'I live on a Family Island — can I report too?',
			a: 'Absolutely. The report form and WhatsApp flow cover all the islands, from Grand Bahama to Inagua. Even if you don\'t share your device location, your report is placed on the map at your island and area, and it can form a verified cluster just like in New Providence when neighbours confirm it.'
		},
		{
			q: 'How long do reports stay on the map?',
			a: 'Active reports stay while the issue is live and expire after about 12 hours unless the area is re-confirmed. Once something is marked resolved or restored, the marker stays visible for about 6 more hours (so neighbours can see the power is back), then it leaves the map and joins the historical record.'
		},
		{
			q: 'Is my exact location shown publicly?',
			a: 'Never. Sharing device location is optional, and when you do, coordinates are rounded to roughly a 110-metre grid on your own device before they\'re sent. The public map shows approximate positions and area-level clusters only. See our Privacy page for the details.'
		},
		{
			q: 'How do I report by WhatsApp?',
			a: 'Once our WhatsApp line launches, you\'ll simply message it and answer a few quick questions — which island, which area, what\'s happening — and your report goes straight to the live map. No app or account needed. Follow this page for the number announcement.'
		},
		{
			q: 'An outage damaged my fridge / TV / appliances. What should I do?',
			a: 'Report it here (choose "Appliance Damage") and keep everything: the appliance itself, receipts, photos, and any repair estimates. Do not discard damaged equipment before inspection. If a verified outage cluster exists for your area and time, your report is linked to it as supporting evidence. A guided claim-packet helper that follows BPL\'s own claims process is coming soon.'
		},
		{
			q: 'Someone submitted a false report — what happens?',
			a: 'Moderators review flagged and suspicious activity and can hide false reports. Verification also protects the map automatically: a cluster only shows as verified when multiple different people confirm it, and submission rates are limited per person.'
		},
		{
			q: 'Who is behind LightWatch242?',
			a: 'LightWatch242 is built and operated by First Glance Bahamas as part of a wider civic-tech effort. We publish what the community reports — verified, timestamped, and by area — and let the facts speak. Use the Contact page for questions or partnership ideas.'
		}
	];
</script>

<svelte:head>
	<title>FAQ — LightWatch242</title>
</svelte:head>

<div class="mx-auto max-w-2xl px-4 py-8">
	<h1 class="text-2xl font-extrabold text-navy-800">Frequently asked questions</h1>
	<p class="mt-1 text-sm text-slate-500">Everything people ask us about LightWatch242.</p>

	<div class="mt-6 space-y-2.5">
		{#each faqs as faq (faq.q)}
			<details class="group rounded-2xl bg-white shadow-sm ring-1 ring-slate-100 open:ring-gold-300">
				<summary
					class="flex cursor-pointer items-center justify-between gap-3 px-5 py-4 text-sm font-bold text-navy-800 select-none"
				>
					{faq.q}
					<span
						class="shrink-0 rounded-full bg-slate-100 p-1 text-slate-500 transition-transform group-open:rotate-180"
					>
						<svg class="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2.5">
							<path stroke-linecap="round" stroke-linejoin="round" d="M19 9l-7 7-7-7" />
						</svg>
					</span>
				</summary>
				<p class="px-5 pb-4 text-sm leading-relaxed text-slate-600">{faq.a}</p>
			</details>
		{/each}
	</div>

	<div class="mt-8 rounded-2xl bg-navy-700 p-5 text-center">
		<p class="text-sm font-bold text-white">Still have a question?</p>
		<div class="mt-3 flex justify-center gap-2">
			<a
				href="/contact"
				class="rounded-xl bg-gold-400 px-5 py-2.5 text-sm font-extrabold text-navy-900 hover:bg-gold-300"
			>
				Contact us
			</a>
			<a
				href="/report"
				class="rounded-xl bg-navy-600 px-5 py-2.5 text-sm font-bold text-white ring-1 ring-navy-500 hover:bg-navy-500"
			>
				Report an issue
			</a>
		</div>
	</div>
</div>
