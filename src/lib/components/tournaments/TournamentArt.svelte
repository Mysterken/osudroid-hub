<script lang="ts">
	let {
		bannerUrl,
		accentColor = '#ec4899',
		small = false,
		eager = false
	}: {
		bannerUrl?: string;
		accentColor?: string;
		/** For a card, where the half size file is sharp enough. */
		small?: boolean;
		/** For artwork at the top of a page. */
		eager?: boolean;
	} = $props();

	let failedUrl = $state<string>();

	const src = $derived(
		small ? bannerUrl?.replace(/\/covers\/cover@2x\.jpg$/, '/covers/cover.jpg') : bannerUrl
	);
</script>

<!-- Fills its positioned parent, edge to edge. The shade keeps white text at 4.5:1 on any artwork. -->
<div class="absolute inset-0 overflow-hidden bg-[#17171F]" aria-hidden="true">
	{#if src && src !== failedUrl}
		<img
			{src}
			alt=""
			class="size-full object-cover"
			onerror={() => (failedUrl = src)}
			decoding="async"
			loading={eager ? 'eager' : 'lazy'}
			fetchpriority={eager ? 'high' : undefined}
		/>
	{:else}
		<div
			class="size-full"
			style="background: radial-gradient(circle at 85% 20%, {accentColor}55 0%, transparent 55%), linear-gradient(135deg, #38243f 0%, #17171f 70%);"
		></div>
	{/if}
	<div class="absolute inset-0 bg-linear-to-t from-black/75 to-black/50"></div>
</div>
