<script lang="ts">
	import { browser } from '$app/environment';
	import {
		isFollowedLocally,
		pushSupport,
		subscribeToArea,
		unsubscribeFromArea,
		type PushSupport
	} from '$lib/pushClient';

	let { island, area }: { island: string; area: string } = $props();

	let support = $state<PushSupport>('unsupported');
	let following = $state(false);
	let busy = $state(false);
	let message = $state('');
	let showInstallTip = $state(false);

	$effect(() => {
		if (!browser) return;
		support = pushSupport();
		if (support === 'supported') following = isFollowedLocally(island, area);
	});

	async function toggle(): Promise<void> {
		if (busy) return;
		busy = true;
		message = '';
		try {
			if (following) {
				await unsubscribeFromArea(island, area);
				following = false;
				message = `Alerts for ${area} turned off.`;
			} else {
				await subscribeToArea(island, area);
				following = true;
				message = `You'll be notified when this outage is verified and when power looks restored.`;
			}
		} catch (err) {
			message = err instanceof Error ? err.message : 'Something went wrong — please try again.';
		} finally {
			busy = false;
		}
	}
</script>

{#if support === 'supported'}
	<button
		onclick={toggle}
		disabled={busy}
		class="flex w-full items-center justify-center gap-2 rounded-xl px-4 py-3 text-sm font-bold transition-colors disabled:opacity-60 {following
			? 'bg-navy-50 text-navy-700 ring-1 ring-navy-200 hover:bg-navy-100'
			: 'bg-navy-700 text-white hover:bg-navy-600'}"
	>
		{#if busy}
			Working…
		{:else if following}
			🔕 Alerts on for {area} — tap to turn off
		{:else}
			🔔 Notify me about {area}
		{/if}
	</button>
	{#if message}
		<p class="mt-1.5 text-center text-xs text-slate-500">{message}</p>
	{/if}
{:else if support === 'needs-install'}
	<button
		onclick={() => (showInstallTip = !showInstallTip)}
		class="flex w-full items-center justify-center gap-2 rounded-xl bg-navy-50 px-4 py-3 text-sm font-bold text-navy-700 ring-1 ring-navy-200 hover:bg-navy-100"
	>
		🔔 Get alerts on iPhone
	</button>
	{#if showInstallTip}
		<p class="mt-1.5 rounded-lg bg-sky-50 px-3 py-2 text-xs leading-relaxed text-sky-900 ring-1 ring-sky-200">
			To receive alerts on iPhone or iPad, first add LightWatch242 to your home screen: tap the
			<b>Share</b> button in Safari, choose <b>“Add to Home Screen”</b>, then open the app and tap
			this button again.
		</p>
	{/if}
{/if}
