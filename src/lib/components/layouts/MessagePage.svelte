<script lang="ts">
	import type { Snippet } from 'svelte';

	let {
		title,
		message,
		code,
		children
	}: {
		title: string;
		message: string;
		/** HTTP status, shown in the ring instead of the cross. */
		code?: number;
		children?: Snippet;
	} = $props();
</script>

<!-- A message alone in the middle of the page -->
<div class="flex grow flex-col items-center justify-center gap-2 py-10 text-center">
	<div
		class="grid size-14 place-items-center rounded-full border-2 border-gray-400 p-1.5"
		aria-hidden={code === undefined}
	>
		<div
			class="grid size-full place-items-center rounded-full border-2 border-[#555] text-gray-300"
		>
			{#if code === undefined}
				<svg viewBox="0 0 16 16" class="size-4" fill="none" stroke="currentColor" stroke-width="2">
					<path d="M2 2l12 12M14 2L2 14" stroke-linecap="round" />
				</svg>
			{:else}
				<span class="text-xs font-bold">{code}</span>
			{/if}
		</div>
	</div>
	<h1 class="mt-3 text-2xl font-bold text-white">{title}</h1>
	<p class="max-w-72 text-sm text-gray-400">{message}</p>
	{@render children?.()}
</div>
