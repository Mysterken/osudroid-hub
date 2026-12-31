<script lang="ts">
	import { tooltip } from '#lib/actions/tooltip.ts';
	import { ICON_MODS } from '#lib/utils/modRow.ts';
	import { playUtils } from '#lib/utils/playUtils.ts';

	let {
		mod,
		size = 24,
		length = 1
	}: { mod: string | { acronym: string }; size?: number; length?: number } = $props();

	let normalizedMod = $derived(typeof mod === 'object' ? mod.acronym : String(mod));

	const modIcons = import.meta.glob('#lib/assets/modicons/*.webp', {
		eager: true,
		import: 'default'
	});
	const imgSrc = $derived(modIcons[`/src/lib/assets/modicons/${normalizedMod}.webp`] as string);
	let modName = $derived(playUtils.convertAliasToLongModName(normalizedMod));
</script>

{#if ICON_MODS.has(normalizedMod)}
	<img
		class=" h-auto object-contain"
		src={imgSrc}
		alt={`${mod} mod icon`}
		style="max-width: {size}px"
		use:tooltip={{ text: modName }}
	/>
{/if}

{#if normalizedMod.startsWith('x')}
	<div
		class="
		flex items-center justify-center
		bg-[#1e1e1e]
		border-[#3C3C3C] border rounded-[5px]
		text-white text-xs font-bold
		px-2 {length > 1 ? 'ml-2' : ''}"
	>
		{mod}
	</div>
{/if}
