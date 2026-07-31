<script lang="ts">
	import { page } from '$app/state';
	import { facebookShareHref, shareBackUrl, whatsappShareHref } from '$lib/share';

	// One share block, two layouts: the full stack (report confirmation) and a
	// compact row (map sidebar). Every channel links back to the live map with
	// a per-channel utm_source so shares are measurable.
	let {
		text,
		path = '/',
		whatsappLabel = 'Share on WhatsApp',
		compact = false
	}: {
		text: string;
		/** Site path the share links back to (default: the live map). */
		path?: string;
		whatsappLabel?: string;
		compact?: boolean;
	} = $props();

	const origin = $derived(page.data.origin ?? page.url.origin);
	let copied = $state(false);

	async function nativeShare(): Promise<void> {
		const url = shareBackUrl(origin, 'native', path);
		if (navigator.share) {
			try {
				await navigator.share({ title: 'LightWatch242', text, url });
				return;
			} catch {
				// user dismissed the sheet — nothing to do
				return;
			}
		}
		try {
			await navigator.clipboard.writeText(`${text} ${url}`);
			copied = true;
			setTimeout(() => (copied = false), 2000);
		} catch {
			// clipboard unavailable (very old browser) — the other buttons still work
		}
	}
</script>

{#snippet whatsappIcon(cls: string)}
	<svg class={cls} viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
		<path
			d="M12.04 2a9.9 9.9 0 0 0-8.51 14.96L2 22l5.18-1.5A9.9 9.9 0 1 0 12.04 2Zm0 18.06a8.1 8.1 0 0 1-4.13-1.13l-.3-.18-3.07.89.9-3-.2-.31a8.14 8.14 0 1 1 6.8 3.73Zm4.46-6.1c-.24-.12-1.44-.71-1.66-.79-.22-.08-.39-.12-.55.12-.16.24-.63.79-.77.95-.14.16-.28.18-.53.06-.24-.12-1.03-.38-1.96-1.21-.72-.64-1.21-1.44-1.35-1.68-.14-.24-.02-.37.1-.5.11-.11.25-.28.37-.42.12-.14.16-.24.24-.4.08-.16.04-.3-.02-.42-.06-.12-.55-1.32-.75-1.81-.2-.48-.4-.41-.55-.42h-.47c-.16 0-.42.06-.65.3-.22.24-.85.83-.85 2.03 0 1.2.87 2.36 1 2.52.12.16 1.72 2.62 4.16 3.68.58.25 1.03.4 1.39.51.58.19 1.11.16 1.53.1.47-.07 1.44-.59 1.64-1.16.2-.57.2-1.05.14-1.16-.06-.1-.22-.16-.46-.28Z"
		/>
	</svg>
{/snippet}

{#snippet facebookIcon(cls: string)}
	<svg class={cls} viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
		<path
			d="M22 12.06C22 6.5 17.52 2 12 2S2 6.5 2 12.06c0 5.02 3.66 9.18 8.44 9.94v-7.03H7.9v-2.9h2.54V9.85c0-2.52 1.5-3.91 3.78-3.91 1.09 0 2.23.2 2.23.2v2.46H15.2c-1.24 0-1.63.78-1.63 1.57v1.89h2.78l-.45 2.9h-2.33V22c4.78-.76 8.44-4.92 8.44-9.94Z"
		/>
	</svg>
{/snippet}

{#if compact}
	<div class="flex items-center gap-1.5">
		<a
			href={whatsappShareHref(text, shareBackUrl(origin, 'whatsapp', path))}
			target="_blank"
			rel="noopener noreferrer"
			aria-label="Share on WhatsApp"
			class="flex h-8 flex-1 items-center justify-center gap-1.5 rounded-lg bg-[#25D366] text-[11px] font-bold text-white hover:opacity-90"
		>
			{@render whatsappIcon('h-3.5 w-3.5')} WhatsApp
		</a>
		<a
			href={facebookShareHref(shareBackUrl(origin, 'facebook', path))}
			target="_blank"
			rel="noopener noreferrer"
			aria-label="Share on Facebook"
			class="flex h-8 flex-1 items-center justify-center gap-1.5 rounded-lg bg-[#1877F2] text-[11px] font-bold text-white hover:opacity-90"
		>
			{@render facebookIcon('h-3.5 w-3.5')} Facebook
		</a>
		<button
			onclick={nativeShare}
			aria-label="More sharing options"
			class="flex h-8 flex-1 items-center justify-center gap-1 rounded-lg bg-navy-50 text-[11px] font-bold text-navy-700 ring-1 ring-navy-100 hover:bg-navy-100"
		>
			{copied ? '✓ Copied' : '🔗 Copy link'}
		</button>
	</div>
{:else}
	<div class="grid gap-2">
		<a
			href={whatsappShareHref(text, shareBackUrl(origin, 'whatsapp', path))}
			target="_blank"
			rel="noopener noreferrer"
			class="flex items-center justify-center gap-2 rounded-xl bg-[#25D366] px-4 py-3 text-sm font-bold text-white hover:opacity-90"
		>
			{@render whatsappIcon('h-4.5 w-4.5')}
			{whatsappLabel}
		</a>
		<div class="grid grid-cols-2 gap-2">
			<a
				href={facebookShareHref(shareBackUrl(origin, 'facebook', path))}
				target="_blank"
				rel="noopener noreferrer"
				class="flex items-center justify-center gap-2 rounded-xl bg-[#1877F2] px-4 py-3 text-sm font-bold text-white hover:opacity-90"
			>
				{@render facebookIcon('h-4.5 w-4.5')} Facebook
			</a>
			<button
				onclick={nativeShare}
				class="flex items-center justify-center gap-2 rounded-xl bg-navy-50 px-4 py-3 text-sm font-bold text-navy-700 ring-1 ring-navy-100 hover:bg-navy-100"
			>
				{copied ? '✓ Link copied' : '🔗 More options'}
			</button>
		</div>
	</div>
{/if}
