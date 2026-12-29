<script lang="ts">
	import ModIcon from '#lib/components/ui/ModIcon.svelte';
	import { MOD_STEP, modIconWidth, shownMods } from '#lib/utils/modRow.ts';

	let {
		mods,
		wide = false,
		class: className = ''
	}: { mods: (string | { acronym: string })[]; wide?: boolean; class?: string } = $props();

	let shown = $derived(shownMods(mods));
	let width = $derived(modIconWidth(mods, wide));
</script>

<!-- One line always: the icons overlap when the room runs out, the last one stays whole -->
{#if shown.length > 0}
	<span
		class="mods flex min-w-0 items-center {className}"
		style="--icon: {width}px; --step: {wide ? width - 5 : MOD_STEP}px"
	>
		{#each shown as mod, i (i)}
			{#if mod.startsWith('x')}
				<span class="shrink-0 [&>div]:ml-0 {wide ? 'pl-1 [&>div]:px-1' : 'pl-0.5 [&>div]:px-0.5'}">
					<ModIcon {mod} />
				</span>
			{:else}
				<span
					class="flex min-w-(--step) shrink basis-[calc(var(--icon)-4px)] last-of-type:shrink-0 last-of-type:basis-(--icon) {shown[
						i + 1
					]?.startsWith('x') || i === shown.length - 1
						? 'shrink-0! basis-(--icon)!'
						: ''}"
				>
					<span class="w-(--icon) shrink-0"><ModIcon size={width} {mod} /></span>
				</span>
			{/if}
		{/each}
	</span>
{/if}
