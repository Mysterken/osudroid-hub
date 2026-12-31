<script lang="ts">
	let {
		title,
		href,
		linkLabel
	}: {
		title: string;
		/** Where the link at the right goes, if there is one. */
		href?: string;
		linkLabel?: string;
	} = $props();
</script>

<div class="flex items-baseline justify-between gap-4">
	<h2 class="text-[15px] font-semibold text-gray-200 tablet-sm:text-base">{title}</h2>
	{#if href}
		<!-- eslint-disable-next-line svelte/no-navigation-without-resolve -- made with localHref() -->
		<a {href} class="shrink-0 text-[13px] font-semibold text-pink-400 hover:underline">
			{linkLabel}
		</a>
	{/if}
</div>
