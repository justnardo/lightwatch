<script lang="ts">
	import { page } from '$app/state';
	import DisclaimerBanner from '$lib/components/DisclaimerBanner.svelte';
	import InstallPrompt from '$lib/components/InstallPrompt.svelte';
	import { flushQueuedReports } from '$lib/offlineQueue';
	import './layout.css';

	let { children, data } = $props();

	// Deliver any reports that were filed while offline — on load and whenever
	// the connection comes back, from any page.
	$effect(() => {
		void flushQueuedReports();
		const flush = () => void flushQueuedReports();
		window.addEventListener('online', flush);
		return () => window.removeEventListener('online', flush);
	});

	const links = [
		{ href: '/', label: 'Live Map' },
		{ href: '/dashboard', label: 'Dashboard' },
		{ href: '/history', label: 'History' },
		{ href: '/faq', label: 'FAQ' },
		{ href: '/about', label: 'About' },
		{ href: '/contact', label: 'Contact' }
	];

	let menuOpen = $state(false);

	// Social share defaults. Pages set their own <title>; these OG/Twitter tags
	// give every shared link a proper preview card (title, description, logo).
	const shareTitle = 'LightWatch242 — Live outage map for The Bahamas';
	const shareDesc =
		'Community-powered power outage and streetlight reporting for The Bahamas. Report via WhatsApp or the web and see verified outage clusters on a live map.';
	// Purpose-built 1200×630 JPG (WhatsApp/Facebook render this reliably; webp is
	// flaky for link previews).
	const shareImg = $derived(`${data.origin}/share-card.jpg`);
</script>

<svelte:head>
	<meta property="og:type" content="website" />
	<meta property="og:site_name" content="LightWatch242" />
	<meta property="og:title" content={shareTitle} />
	<meta property="og:description" content={shareDesc} />
	<meta property="og:url" content={page.url.href} />
	<meta property="og:image" content={shareImg} />
	<meta property="og:image:width" content="1200" />
	<meta property="og:image:height" content="630" />
	<meta property="og:image:alt" content="A family in Nassau checking their phone by lantern light during a power outage" />
	<meta name="twitter:card" content="summary_large_image" />
	<meta name="twitter:title" content={shareTitle} />
	<meta name="twitter:description" content={shareDesc} />
	<meta name="twitter:image" content={shareImg} />
</svelte:head>

<a
	href="#main"
	class="sr-only focus:absolute focus:top-3 focus:left-3 focus:z-[2000] focus:not-sr-only focus:rounded-lg focus:bg-navy-800 focus:px-4 focus:py-2 focus:text-sm focus:font-bold focus:text-white"
>
	Skip to main content
</a>

<div class="flex min-h-dvh flex-col">
	{#if data.demoInProd}
		<p class="bg-red-600 px-4 py-1.5 text-center text-xs font-bold text-white">
			⚠️ Configuration warning: running on demo/sample data — Supabase is not connected. Set the
			Supabase environment variables to serve real reports.
		</p>
	{/if}
	<DisclaimerBanner />

	<header class="sticky top-0 z-[1001] border-b border-navy-100 bg-white/95 backdrop-blur">
		<nav class="mx-auto flex max-w-6xl items-center gap-3 px-4 py-2.5">
			<a href="/" class="flex items-center gap-2" aria-label="LightWatch242 home">
				<img src="/logo.png" alt="" class="h-9 w-9 object-contain" />
				<span class="text-lg font-extrabold tracking-tight">
					<span class="text-navy-700">LightWatch</span><span class="text-gold-400">242</span>
				</span>
			</a>

			<div class="ml-auto hidden items-center gap-1 sm:flex">
				{#each links as link (link.href)}
					<a
						href={link.href}
						aria-current={page.url.pathname === link.href ? 'page' : undefined}
						class="rounded-lg px-3 py-1.5 text-sm font-medium transition-colors {page.url
							.pathname === link.href
							? 'bg-navy-50 text-navy-700'
							: 'text-slate-600 hover:bg-slate-100 hover:text-navy-700'}"
					>
						{link.label}
					</a>
				{/each}
				<InstallPrompt class="ml-1" />
				<a
					href="/report"
					class="ml-2 rounded-lg bg-gold-400 px-4 py-1.5 text-sm font-bold text-navy-900 shadow-sm transition-colors hover:bg-gold-300"
				>
					⚡ Report an Issue
				</a>
			</div>

			<button
				class="ml-auto rounded-lg p-2 text-navy-700 hover:bg-slate-100 sm:hidden"
				onclick={() => (menuOpen = !menuOpen)}
				aria-label="Toggle menu"
				aria-expanded={menuOpen}
			>
				<svg class="h-6 w-6" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2">
					{#if menuOpen}
						<path stroke-linecap="round" stroke-linejoin="round" d="M6 18L18 6M6 6l12 12" />
					{:else}
						<path stroke-linecap="round" stroke-linejoin="round" d="M4 6h16M4 12h16M4 18h16" />
					{/if}
				</svg>
			</button>
		</nav>

		{#if menuOpen}
			<div class="border-t border-slate-100 bg-white px-4 py-2 sm:hidden">
				{#each links as link (link.href)}
					<a
						href={link.href}
						onclick={() => (menuOpen = false)}
						class="block rounded-lg px-3 py-2.5 text-sm font-medium {page.url.pathname ===
						link.href
							? 'bg-navy-50 text-navy-700'
							: 'text-slate-600'}"
					>
						{link.label}
					</a>
				{/each}
				<a
					href="/report"
					onclick={() => (menuOpen = false)}
					class="mt-1 mb-2 block rounded-lg bg-gold-400 px-3 py-2.5 text-center text-sm font-bold text-navy-900"
				>
					⚡ Report an Issue
				</a>
				<InstallPrompt class="mb-2 w-full" />
			</div>
		{/if}
	</header>

	<main id="main" class="flex-1">
		{@render children()}
	</main>

	<footer class="border-t border-navy-100 bg-navy-900 text-navy-100">
		<div class="mx-auto grid max-w-6xl gap-6 px-4 py-8 sm:grid-cols-3">
			<div>
				<div class="flex items-center gap-2">
					<img src="/logo.png" alt="" class="h-8 w-8 rounded bg-white/90 object-contain p-0.5" />
					<span class="font-extrabold text-white">LightWatch<span class="text-gold-400">242</span></span>
				</div>
				<p class="mt-2 text-xs leading-relaxed text-navy-200">
					Community-powered outage and streetlight reporting for The Bahamas. Report it. Confirm
					it. Stay informed.
				</p>
			</div>
			<div class="text-sm">
				<h3 class="mb-2 font-bold text-white">Platform</h3>
				<ul class="space-y-1.5 text-navy-200">
					<li><a href="/" class="hover:text-gold-300">Live outage map</a></li>
					<li><a href="/report" class="hover:text-gold-300">Report an issue</a></li>
					<li><a href="/dashboard" class="hover:text-gold-300">Community dashboard</a></li>
					<li><a href="/faq" class="hover:text-gold-300">FAQ</a></li>
					<li><a href="/contact" class="hover:text-gold-300">Contact us</a></li>
					<li><a href="/privacy" class="hover:text-gold-300">Privacy</a></li>
				</ul>
			</div>
			<div class="text-xs leading-relaxed text-navy-300">
				<h3 class="mb-2 text-sm font-bold text-white">Important</h3>
				<p>
					LightWatch242 is not affiliated with Bahamas Power and Light or any official utility
					provider. For electrical emergencies (downed lines, fires), call BPL at 302-1800 or
					emergency services at 919 first.
				</p>
				<p class="mt-3 text-navy-400">Built by First Glance Bahamas</p>
			</div>
		</div>
	</footer>
</div>
