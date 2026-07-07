<script lang="ts">
	import type { Notice } from '$lib/types';

	let { notices }: { notices: Notice[] } = $props();

	let viewportEl = $state<HTMLElement | undefined>();
	let contentEl = $state<HTMLElement | undefined>();
	let overflows = $state(false);

	// Scroll only when the strip is wider than the viewport; short notices stay
	// static. Re-measured on resize and whenever the notices change.
	$effect(() => {
		void notices;
		if (!viewportEl || !contentEl) return;
		const check = () => {
			overflows = contentEl!.scrollWidth > viewportEl!.clientWidth;
		};
		check();
		const ro = new ResizeObserver(check);
		ro.observe(viewportEl);
		ro.observe(contentEl);
		return () => ro.disconnect();
	});

	// Loop duration scales with content so long notices don't fly by.
	const durationS = $derived.by(() => {
		const chars = notices.reduce((n, t) => n + t.text.length + 12, 0);
		return Math.min(90, Math.max(16, Math.round(chars * 0.35)));
	});
</script>

{#if notices.length > 0}
	<div
		class="flex items-center gap-2.5 border-b border-gold-200 bg-gold-50 px-3 py-2 sm:px-4"
		role="status"
		aria-live="polite"
	>
		<span
			class="flex h-6 w-6 shrink-0 animate-pulse items-center justify-center rounded-full bg-gold-400 text-xs"
			aria-hidden="true"
		>
			📢
		</span>
		<div bind:this={viewportEl} class="ticker-viewport min-w-0 flex-1 overflow-hidden">
			<div
				class="ticker-track flex w-max items-center"
				class:ticker-scrolling={overflows}
				style="--ticker-duration: {durationS}s"
			>
				{#snippet strip(hidden: boolean)}
					<div
						class="flex w-max shrink-0 items-center whitespace-nowrap text-xs font-semibold text-navy-800 sm:text-[13px]"
						aria-hidden={hidden}
					>
						{#each notices as notice (notice.id)}
							<span>{notice.text}</span>
							{#if notice.linkUrl}
								<a
									href={notice.linkUrl}
									target="_blank"
									rel="noopener noreferrer"
									tabindex={hidden ? -1 : undefined}
									class="ml-1.5 whitespace-nowrap text-gold-600 underline decoration-gold-400 underline-offset-2 hover:text-gold-700"
								>
									Source ↗
								</a>
							{/if}
							<span class="mx-4 text-gold-500" aria-hidden="true">•</span>
						{/each}
					</div>
				{/snippet}
				<div bind:this={contentEl} class="flex w-max shrink-0 items-center">
					{@render strip(false)}
				</div>
				{#if overflows}
					{@render strip(true)}
				{/if}
			</div>
		</div>
	</div>
{/if}

<style>
	@keyframes ticker-scroll {
		from {
			transform: translateX(0);
		}
		to {
			transform: translateX(-50%);
		}
	}
	.ticker-scrolling {
		animation: ticker-scroll var(--ticker-duration, 30s) linear infinite;
	}
	/* Let readers pause the ticker to click the source link or finish reading. */
	.ticker-viewport:hover .ticker-scrolling,
	.ticker-viewport:focus-within .ticker-scrolling {
		animation-play-state: paused;
	}
	@media (prefers-reduced-motion: reduce) {
		.ticker-scrolling {
			animation: none;
		}
	}
</style>
