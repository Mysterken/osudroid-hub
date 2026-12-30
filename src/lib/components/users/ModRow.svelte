<script lang="ts">
	import ModIcon from '#lib/components/ui/ModIcon.svelte';
	import { modGapStyle, modIconWidth, shownMods } from '#lib/utils/modRow.ts';

	let {
		mods,
		wide = false,
		size,
		class: className = ''
	}: {
		mods: (string | { acronym: string })[];
		wide?: boolean;
		/** Icon width, where a phone's differs from the usual one. */
		size?: number;
		class?: string;
	} = $props();

	let shown = $derived(shownMods(mods));
	let width = $derived(size ?? modIconWidth(wide));
</script>

<!-- Never touching: when the room runs out the icons get smaller, the speed box stays readable -->
{#if shown.length > 0}
	<span
		class="mods flex min-w-0 items-center justify-end {className}"
		style="column-gap: {modGapStyle(mods, wide)}"
	>
		{#each shown as mod, i (i)}
			{#if mod.startsWith('x')}
				<span class="shrink-0 [&>div]:ml-0 {wide ? '[&>div]:px-1' : '[&>div]:px-0.5'}">
					<ModIcon {mod} />
				</span>
			{:else}
				<span class="flex min-w-0 shrink [&>img]:w-full" style="width: {width}px">
					<ModIcon size={width} {mod} />
				</span>
			{/if}
		{/each}
	</span>
{/if}
