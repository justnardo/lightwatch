<script lang="ts">
	import { page } from '$app/state';

	// Per-page social/search metadata. The root layout carries the site-wide
	// tags (og:type, og:site_name, og:url, canonical); each public page renders
	// this once so shared links preview with a page-specific title,
	// description, and the branded share card.
	//
	// The card is deliberately a small JPEG. WhatsApp — the way most of this
	// site will actually spread — gives up on link-preview images long before a
	// megabyte and simply renders no picture at all, with no error to notice.
	// Keep /share-card.jpg comfortably under a few hundred KB and at the 1200x630
	// declared below; those two numbers are the whole contract.
	let {
		title,
		description,
		image = '/share-card.jpg',
		imageAlt =
			'LightWatch242 — community-powered power outage reporting across The Bahamas'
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
