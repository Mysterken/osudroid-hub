<script lang="ts">
	import type { Snippet } from 'svelte';

	let { children }: { children: Snippet } = $props();
</script>

<!-- The content is at most 1200px wide and lines up with the top bar -->
<main
	class="mx-auto flex w-full max-w-[1328px] grow flex-col px-3 pt-4 pb-8 tablet-sm:px-5 tablet-sm:pt-7 tablet-sm:pb-10 desktop-sm:px-16"
>
	{@render children()}
</main>
