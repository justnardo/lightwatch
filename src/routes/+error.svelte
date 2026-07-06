<script lang="ts">
	import { page } from '$app/state';

	const is404 = $derived(page.status === 404);
	const heading = $derived(is404 ? 'This page is off the grid' : 'Something went dark');
	const message = $derived(
		is404
			? "We couldn't find that page — it may have moved or never existed. The live map is still up and running."
			: (page.error?.message ??
					'An unexpected error occurred on our end. Crews are on it — please try again in a moment.')
	);
</script>

<svelte:head>
	<title>{page.status} — LightWatch242</title>
	<meta name="robots" content="noindex" />
</svelte:head>

<div class="relative flex min-h-[calc(100dvh-6.5rem)] items-center justify-center overflow-hidden">
	<!-- Repair-crew photo backdrop -->
	<img
		src="/repair-crew-night.webp"
		alt="Utility crew repairing power lines at night in a Nassau neighbourhood"
		class="absolute inset-0 h-full w-full object-cover"
	/>
	<div class="absolute inset-0 bg-navy-900/80"></div>

	<div class="relative mx-4 max-w-md rounded-2xl bg-white/95 p-7 text-center shadow-2xl backdrop-blur">
		<div class="text-5xl font-black text-gold-400 tabular-nums">{page.status}</div>
		<h1 class="mt-2 text-xl font-extrabold text-navy-800">{heading}</h1>
		<p class="mt-2 text-sm leading-relaxed text-slate-600">{message}</p>

		<div class="mt-5 grid gap-2">
			<a
				href="/"
				class="rounded-xl bg-gold-400 px-5 py-3 text-sm font-extrabold text-navy-900 transition-colors hover:bg-gold-300"
			>
				<span class="lw-bolt" aria-hidden="true">⚡</span> Back to the live map
			</a>
			<a
				href="/report"
				class="rounded-xl bg-navy-700 px-5 py-3 text-sm font-bold text-white transition-colors hover:bg-navy-600"
			>
				Report an issue
			</a>
		</div>

		<p class="mt-4 text-[11px] leading-relaxed text-slate-400">
			For electrical emergencies, call BPL at 302-1800 or emergency services at 919.
		</p>
	</div>
</div>
