<script lang="ts">
	let { mode }: { mode: 'demo' | 'supabase' } = $props();
</script>

{#if mode === 'demo'}
	<span
		class="inline-flex items-center gap-1 rounded-full bg-gold-100 px-2.5 py-0.5 text-[11px] font-semibold text-gold-700 ring-1 ring-gold-300"
		title="Running on built-in sample data. Add Supabase keys to .env to go live."
	>
		<span class="h-1.5 w-1.5 rounded-full bg-gold-400"></span>
		Demo data
	</span>
{/if}
