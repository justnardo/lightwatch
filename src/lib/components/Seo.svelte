<script lang="ts">
	import { page } from '$app/state';
	import { WIDE_CARD, type ShareCard } from '$lib/shareCard';

	// Per-page social/search metadata. The root layout carries the site-wide
	// tags (og:type, og:site_name, og:url, canonical); each public page renders
	// this once so shared links preview with a page-specific title,
	// description, and the branded share card.
	//
	// The card is deliberately a small JPEG. WhatsApp — the way most of this
	// site will actually spread — gives up on link-preview images long before a
	// megabyte and simply renders no picture at all, with no error to notice.
	// Keep both cards comfortably under a few hundred KB.
	//
	// Which card, and therefore which dimensions, depends on the crawler asking:
	// the root layout picks it from the User-Agent (src/lib/shareCard.ts). The
	// width/height below must keep describing the image actually served, so they
	// come from the card rather than being hardcoded.
	let {
		title,
		description,
		image,
		imageAlt
	}: {
		title: string;
		description: string;
		/** Override the crawler-picked card. Assumed 1.91:1, like the wide card. */
		image?: string;
		imageAlt?: string;
	} = $props();

	const card = $derived((page.data.shareCard as ShareCard | undefined) ?? WIDE_CARD);
	const src = $derived(image ?? card.url);
	// An override is a bare path with no dimensions of its own, so fall back to
	// the wide card's — the shape every override so far has been.
	const dims = $derived(image ? WIDE_CARD : card);
	const absImage = $derived(src.startsWith('http') ? src : `${page.data.origin ?? ''}${src}`);
</script>

<svelte:head>
	<title>{title}</title>
	<meta name="description" content={description} />
	<meta property="og:title" content={title} />
	<meta property="og:description" content={description} />
	<meta property="og:image" content={absImage} />
	<meta property="og:image:width" content={String(dims.width)} />
	<meta property="og:image:height" content={String(dims.height)} />
	<meta property="og:image:alt" content={imageAlt ?? card.alt} />
	<meta name="twitter:card" content="summary_large_image" />
	<meta name="twitter:title" content={title} />
	<meta name="twitter:description" content={description} />
	<meta name="twitter:image" content={absImage} />
</svelte:head>
