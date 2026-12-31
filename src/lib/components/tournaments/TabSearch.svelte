<script lang="ts">
	import { SearchIcon } from '@lucide/svelte';
	import type { Snippet } from 'svelte';

	let {
		value = $bindable(),
		label,
		placeholder,
		children,
		class: className = ''
	}: {
		value: string;
		/** For screen readers: what is searched. */
		label: string;
		placeholder: string;
		/** Shown to the right of the field. */
		children?: Snippet;
		class?: string;
	} = $props();
</script>

<!-- On desktop this sits in the tab row: the tab's content is its positioned parent -->
<div
	class="flex items-center gap-2 desktop-sm:absolute desktop-sm:right-0 desktop-sm:bottom-full desktop-sm:mb-6.5 {className}"
>
	<div class="relative grow desktop-sm:w-80">
		<SearchIcon
			size={17}
			class="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-gray-400"
		/>
		<input
			type="search"
			bind:value
			{placeholder}
			aria-label={label}
			class="h-10 w-full rounded-[10px] border border-[#3C3C3C] bg-[#2A2A2A] py-0 pr-3 pl-9.5 text-sm text-white placeholder-gray-400 hover:border-[#5A5A5A] tablet-sm:h-9"
		/>
	</div>
	{@render children?.()}
</div>
