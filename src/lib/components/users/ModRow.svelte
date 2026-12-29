<script lang="ts">
	import ModIcon from '#lib/components/ui/ModIcon.svelte';
	import { shownMods } from '#lib/utils/modRow.ts';

	let { mods, class: className = '' }: { mods: (string | { acronym: string })[]; class?: string } =
		$props();

	let shown = $derived(shownMods(mods));
</script>

<!-- One line always: the icons overlap when the room runs out, the last one stays whole -->
{#if shown.length > 0}
	<span class="mods flex min-w-0 items-center {className}">
		{#each shown as mod, i (i)}
			{#if mod.startsWith('x')}
				<span class="shrink-0 pr-0.5 [&>div]:ml-0 [&>div]:px-1">
					<ModIcon {mod} />
				</span>
			{:else}
				<span class="flex min-w-[7px] shrink basis-6 last:shrink-0 last:basis-[22px]">
					<span class="w-[22px] shrink-0"><ModIcon size={22} {mod} /></span>
				</span>
			{/if}
		{/each}
	</span>
{/if}
