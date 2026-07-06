<script lang="ts">
	import type { Notice } from '$lib/types';

	let { notices }: { notices: Notice[] } = $props();

	let index = $state(0);

	// Rotate through notices every 8 s when there's more than one.
	$effect(() => {
		if (notices.length <= 1) return;
		const interval = setInterval(() => {
			index = (index + 1) % notices.length;
		}, 8000);
		return () => clearInterval(interval);
	});

	const current = $derived(notices[Math.min(index, Math.max(0, notices.length - 1))]);
</script>

{#if notices.length > 0 && current}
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
		{#key current.id}
			<p class="min-w-0 flex-1 truncate text-xs font-semibold text-navy-800 sm:text-[13px]">
				{current.text}
				{#if current.linkUrl}
					<a
						href={current.linkUrl}
						target="_blank"
						rel="noopener noreferrer"
						class="ml-1 whitespace-nowrap text-gold-600 underline decoration-gold-400 underline-offset-2 hover:text-gold-700"
					>
						Source ↗
					</a>
				{/if}
			</p>
		{/key}
		{#if notices.length > 1}
			<span class="shrink-0 text-[10px] font-bold text-gold-600 tabular-nums">
				{index + 1}/{notices.length}
			</span>
		{/if}
	</div>
{/if}
