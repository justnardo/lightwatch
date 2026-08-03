<script lang="ts">
	import { browser } from '$app/environment';
	import { isIos, isStandalone } from '$lib/pushClient';
	import { readItem, writeItem } from '$lib/safeStorage';

	// Mobile/tablet install banner. Two paths:
	//   Android/Chromium — `beforeinstallprompt` is stashed and our Install
	//     button triggers the native dialog.
	//   iOS/iPadOS — the event never fires, so we show Add-to-Home-Screen
	//     instructions instead.
	// Desktop deliberately gets nothing (the banner is lg:hidden): installing
	// matters on the phone you grab during an outage. Dismissal snoozes the
	// banner for 30 days.
	interface BeforeInstallPromptEvent extends Event {
		prompt(): Promise<void>;
		userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
	}

	const SNOOZE_KEY = 'lw-install-snooze';
	const SNOOZE_DAYS = 30;

	let deferred = $state<BeforeInstallPromptEvent | null>(null);
	let showIos = $state(false);
	let visible = $state(false);

	// This component lives in the root layout, so its storage access runs on
	// every page — an uncaught SecurityError here (Safari with site data
	// blocked) breaks hydration site-wide. Storage goes through safeStorage.
	function snoozed(): boolean {
		const until = Number(readItem(SNOOZE_KEY) ?? 0);
		return Date.now() < until;
	}

	function dismiss(): void {
		// If the snooze can't be stored the banner may return next visit —
		// mildly annoying, unlike the alternative of a dead page.
		writeItem(SNOOZE_KEY, String(Date.now() + SNOOZE_DAYS * 86_400_000));
		visible = false;
	}

	$effect(() => {
		if (!browser || isStandalone() || snoozed()) return;

		if (isIos()) {
			// Give the page a beat before sliding in — banners that pop during
			// first paint get dismissed reflexively.
			showIos = true;
			const t = setTimeout(() => (visible = true), 2500);
			return () => clearTimeout(t);
		}

		const onPrompt = (e: Event) => {
			e.preventDefault();
			deferred = e as BeforeInstallPromptEvent;
			visible = true;
		};
		const onInstalled = () => {
			deferred = null;
			visible = false;
		};
		window.addEventListener('beforeinstallprompt', onPrompt);
		window.addEventListener('appinstalled', onInstalled);
		return () => {
			window.removeEventListener('beforeinstallprompt', onPrompt);
			window.removeEventListener('appinstalled', onInstalled);
		};
	});

	async function install(): Promise<void> {
		if (!deferred) return;
		await deferred.prompt();
		const { outcome } = await deferred.userChoice;
		deferred = null;
		visible = false;
		if (outcome === 'dismissed') dismiss();
	}
</script>

{#if visible}
	<div
		class="fixed inset-x-3 bottom-3 z-[1500] rounded-2xl bg-navy-800 p-4 shadow-2xl ring-1 ring-white/10 lg:hidden"
		style="padding-bottom: calc(1rem + env(safe-area-inset-bottom, 0px))"
		role="dialog"
		aria-label="Install LightWatch242"
	>
		<div class="flex items-start gap-3">
			<img src="/icon-192.png" alt="" class="h-11 w-11 shrink-0 rounded-xl" />
			<div class="min-w-0 flex-1">
				<p class="text-sm font-extrabold text-white">Keep LightWatch242 on your phone</p>
				{#if showIos}
					<p class="mt-1 text-xs leading-relaxed text-navy-200">
						Tap the <b class="text-white">Share</b> button
						<svg class="inline h-3.5 w-3.5 align-[-2px] text-white" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2">
							<path stroke-linecap="round" stroke-linejoin="round" d="M4 12v7a1 1 0 001 1h14a1 1 0 001-1v-7M16 6l-4-4-4 4M12 2v13" />
						</svg>
						in Safari, then <b class="text-white">“Add to Home Screen”</b> — one tap to the live map
						during the next outage, even on a weak signal.
					</p>
				{:else}
					<p class="mt-1 text-xs leading-relaxed text-navy-200">
						One tap to the live map during the next outage — works even on a weak signal.
					</p>
				{/if}
				{#if !showIos}
					<button
						onclick={install}
						class="mt-2.5 rounded-lg bg-gold-400 px-4 py-2 text-xs font-extrabold text-navy-900 hover:bg-gold-300"
					>
						📲 Install app
					</button>
				{/if}
			</div>
			<button
				onclick={dismiss}
				aria-label="Dismiss install prompt"
				class="shrink-0 rounded-lg p-1 text-navy-300 hover:bg-white/10 hover:text-white"
			>
				<svg class="h-4.5 w-4.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2.5">
					<path stroke-linecap="round" stroke-linejoin="round" d="M6 18L18 6M6 6l12 12" />
				</svg>
			</button>
		</div>
	</div>
{/if}
