<script lang="ts">
	import type { Snippet } from 'svelte';

	let {
		href,
		class: className = '',
		ariaLabel,
		children
	}: {
		href: string;
		class?: string;
		ariaLabel?: string;
		children: Snippet;
	} = $props();
</script>

<!-- eslint-disable-next-line svelte/no-navigation-without-resolve -->
<a {href} target="_blank" rel="noopener noreferrer" aria-label={ariaLabel} class={className}>
	{@render children()}
</a>
