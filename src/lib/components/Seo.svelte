<script lang="ts">
	import { page } from '$app/state';

	// Per-page social/search metadata. The root layout carries the site-wide
	// tags (og:type, og:site_name, og:url, canonical); each public page renders
	// this once so shared links preview with a page-specific title,
	// description, and the live-map card image.
	let {
		title,
		description,
		image = '/share-card-map.jpg',
		imageAlt = 'Live map of community-reported power outages across The Bahamas on LightWatch242'
	}: {
		title: string;
		description: string;
		image?: string;
		imageAlt?: string;
	} = $props();

	const absImage = $derived(
		image.startsWith('http') ? image : `${page.data.origin ?? ''}${image}`
	);
</script>

<svelte:head>
	<title>{title}</title>
	<meta name="description" content={description} />
	<meta property="og:title" content={title} />
	<meta property="og:description" content={description} />
	<meta property="og:image" content={absImage} />
	<meta property="og:image:width" content="1200" />
	<meta property="og:image:height" content="630" />
	<meta property="og:image:alt" content={imageAlt} />
	<meta name="twitter:card" content="summary_large_image" />
	<meta name="twitter:title" content={title} />
	<meta name="twitter:description" content={description} />
	<meta name="twitter:image" content={absImage} />
</svelte:head>
