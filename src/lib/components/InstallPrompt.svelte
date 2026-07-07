<script lang="ts">
	import { browser } from '$app/environment';

	// Chrome/Edge/Android fire `beforeinstallprompt` when the PWA is installable.
	// We stash the event and surface our own button. iOS Safari never fires it —
	// there users install via Share → Add to Home Screen (covered in the FAQ).
	interface BeforeInstallPromptEvent extends Event {
		prompt(): Promise<void>;
		userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
	}

	let { class: className = '' }: { class?: string } = $props();

	let deferred = $state<BeforeInstallPromptEvent | null>(null);

	$effect(() => {
		if (!browser) return;
		const onPrompt = (e: Event) => {
			e.preventDefault();
			deferred = e as BeforeInstallPromptEvent;
		};
		const onInstalled = () => (deferred = null);
		window.addEventListener('beforeinstallprompt', onPrompt);
		window.addEventListener('appinstalled', onInstalled);
		return () => {
			window.removeEventListener('beforeinstallprompt', onPrompt);
			window.removeEventListener('appinstalled', onInstalled);
		};
	});

	async function install() {
		if (!deferred) return;
		await deferred.prompt();
		await deferred.userChoice;
		deferred = null;
	}
</script>

{#if deferred}
	<button
		onclick={install}
		class="rounded-lg px-3 py-1.5 text-sm font-bold text-navy-700 ring-1 ring-navy-200 transition-colors hover:bg-navy-50 {className}"
	>
		📲 Install app
	</button>
{/if}
