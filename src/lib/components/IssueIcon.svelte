<script lang="ts">
	import { ISSUE_ICON_SVG } from '$lib/icons';
	import type { IssueType } from '$lib/types';

	let {
		type,
		class: className = '',
		style = ''
	}: { type: IssueType; class?: string; style?: string } = $props();
</script>

<span class={className} {style} aria-hidden="true">
	<!-- eslint-disable-next-line svelte/no-at-html-tags — static internal SVG strings -->
	{@html ISSUE_ICON_SVG[type]}
</span>
