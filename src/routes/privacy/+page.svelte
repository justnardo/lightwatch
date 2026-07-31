<script lang="ts">
	import Seo from '$lib/components/Seo.svelte';
</script>

<Seo
	title="Privacy notice — LightWatch242"
	description="How LightWatch242 handles your data: no accounts, locations rounded on your device, and reports kept anonymous. Read the full privacy notice."
/>

<div class="mx-auto max-w-2xl px-4 py-8">
	<h1 class="text-2xl font-extrabold text-navy-800">Privacy notice</h1>
	<p class="mt-1 text-sm text-slate-500">Plain-language, because that's how it should be.</p>

	<div class="mt-6 space-y-6 text-sm leading-relaxed text-slate-700">
		<section>
			<h2 class="text-base font-extrabold text-navy-800">Your location</h2>
			<ul class="mt-2 list-disc space-y-1.5 pl-5">
				<li>
					Sharing your device location is <strong>optional</strong>. The area name is always
					enough.
				</li>
				<li>
					If you do share it, coordinates are <strong>rounded on your device</strong> to roughly a
					110-metre grid before they're sent — we never receive your exact address.
				</li>
				<li>
					The public map only ever shows rounded locations and area-level clusters. Exact
					residential positions are never displayed.
				</li>
			</ul>
		</section>

		<section>
			<h2 class="text-base font-extrabold text-navy-800">What we store</h2>
			<ul class="mt-2 list-disc space-y-1.5 pl-5">
				<li>Your report: issue type, island, area, optional description and photo, timestamps.</li>
				<li>
					An anonymous session identifier (a random ID in a cookie, or your WhatsApp number for
					WhatsApp reports) — used to prevent spam and to count <em>distinct</em> reporters for
					verification.
				</li>
				<li>No account, name, or email is required to report.</li>
			</ul>
		</section>

		<section>
			<h2 class="text-base font-extrabold text-navy-800">Photos and evidence</h2>
			<ul class="mt-2 list-disc space-y-1.5 pl-5">
				<li>Only upload photos you're comfortable making public.</li>
				<li>
					Damage-claim evidence (receipts, estimates) is treated as private and is not shown on
					the public map.
				</li>
				<li>Moderators may hide any photo that reveals personal information.</li>
			</ul>
		</section>

		<section>
			<h2 class="text-base font-extrabold text-navy-800">Abuse prevention</h2>
			<ul class="mt-2 list-disc space-y-1.5 pl-5">
				<li>Submission rates are limited per session and per phone number.</li>
				<li>Duplicate and suspicious reports may be flagged, merged, or hidden by moderators.</li>
				<li>Verification counts distinct people — repeat submissions don't inflate clusters.</li>
			</ul>
		</section>

		<section>
			<h2 class="text-base font-extrabold text-navy-800">Who sees the data</h2>
			<ul class="mt-2 list-disc space-y-1.5 pl-5">
				<li>
					The public sees rounded, de-identified reports and aggregated statistics only.
				</li>
				<li>
					Moderators can see exact coordinates and session identifiers, solely for verification
					and abuse handling.
				</li>
				<li>We do not sell personal data.</li>
			</ul>
		</section>

		<section class="rounded-xl bg-navy-50 p-4 ring-1 ring-navy-100">
			<p class="text-navy-900">
				LightWatch242 is a community reporting platform and is not affiliated with Bahamas Power
				and Light or any official utility provider. For electrical emergencies call BPL (302-1800)
				or 919.
			</p>
		</section>
	</div>
</div>
