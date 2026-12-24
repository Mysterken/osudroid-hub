<script lang="ts">
	import { page } from '$app/state';
	import { baseLocale, getLocale, locales } from '#lib/paraglide/runtime.js';
	import { localHref } from '#lib/utils/localHref.ts';

	let {
		title,
		description,
		canonicalUrl = `${page.url.origin}${page.url.pathname}`,
		image,
		imageWidth,
		imageHeight,
		largeImage = true,
		noindex = false,
		jsonLd
	}: {
		title: string;
		description?: string;
		/** Defaults to the current page without its query. */
		canonicalUrl?: string;
		/** Defaults to the site-wide preview image. */
		image?: string;
		imageWidth?: number;
		imageHeight?: number;
		/** Set to false for small square images such as avatars. */
		largeImage?: boolean;
		noindex?: boolean;
		/** Already escaped JSON-LD. */
		jsonLd?: string;
	} = $props();

	const preview = $derived(
		image
			? { url: image, width: imageWidth, height: imageHeight }
			: { url: `${page.url.origin}/og-image.png`, width: 1200, height: 630 }
	);

	function alternateUrl(locale: (typeof locales)[number]): string {
		const { origin, pathname, search } = new URL(canonicalUrl);
		return `${origin}${localHref(`${pathname as `/${string}`}${search}`, locale)}`;
	}
</script>

<svelte:head>
	<title>{title}</title>
	{#if description}
		<meta name="description" content={description} />
		<meta property="og:description" content={description} />
		<meta name="twitter:description" content={description} />
	{/if}
	{#if noindex}
		<meta name="robots" content="noindex" />
	{:else}
		<link rel="canonical" href={canonicalUrl} />
		<meta property="og:url" content={canonicalUrl} />
		{#each locales as locale (locale)}
			<link rel="alternate" hreflang={locale} href={alternateUrl(locale)} />
		{/each}
		<link rel="alternate" hreflang="x-default" href={alternateUrl(baseLocale)} />
	{/if}
	<meta property="og:type" content="website" />
	<meta property="og:locale" content={getLocale() === 'fr' ? 'fr_FR' : 'en_US'} />
	<meta property="og:site_name" content="osu!droid Hub" />
	<meta property="og:title" content={title} />
	<meta property="og:image" content={preview.url} />
	{#if preview.width && preview.height}
		<meta property="og:image:width" content={String(preview.width)} />
		<meta property="og:image:height" content={String(preview.height)} />
	{/if}
	<meta name="twitter:card" content={largeImage ? 'summary_large_image' : 'summary'} />
	<meta name="twitter:title" content={title} />
	<meta name="twitter:image" content={preview.url} />
	{#if jsonLd}
		<svelte:element this={'script'} type="application/ld+json">{jsonLd}</svelte:element>
	{/if}
</svelte:head>
