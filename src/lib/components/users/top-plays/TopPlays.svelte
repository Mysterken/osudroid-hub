<script lang="ts">
	import { m } from '#lib/paraglide/messages.js';
	import TopPlayCard from '#lib/components/users/top-plays/TopPlayCard.svelte';
	import type { MergedPlay, Play } from '#lib/models/play.ts';
	import ShowMoreButton from '#lib/components/ui/ShowMoreButton.svelte';
	import type { BeatmapExtended } from '#lib/models/osuApi/beatmap.ts';

	let {
		topPlays,
		beatmaps,
		itemsToShow = $bindable(5),
		openModal
	}: {
		topPlays: Play[] | MergedPlay[];
		beatmaps: Map<string, BeatmapExtended | null>;
		itemsToShow: number;
		openModal: (beatmap: BeatmapExtended | null | undefined, play?: Play | null) => void;
	} = $props();
</script>

<h2 class="sr-only">{m.top_plays()}</h2>
<div class="flex flex-col gap-2.5">
	<div
		class="grid grid-cols-1 items-start gap-2.5 tablet-sm:grid-cols-2 desktop-sm:grid-cols-1 desktop-sm:gap-4"
	>
		{#each topPlays.slice(0, itemsToShow) as topPlay, index (index)}
			<TopPlayCard
				{index}
				filename={topPlay.Filename}
				mods={topPlay.Mods}
				score={topPlay.MapScore}
				combo={topPlay.MapCombo}
				rank={topPlay.MapRank}
				miss={topPlay.MapMiss}
				accuracy={topPlay.MapAccuracy}
				pp={topPlay.MapPP}
				play={topPlay}
				beatmap={beatmaps.get(topPlay.Hash ?? topPlay.Filename) ?? undefined}
				{openModal}
			/>
		{/each}
	</div>

	<ShowMoreButton steps={[5, 25, 50]} totalItems={topPlays.length} bind:itemsToShow />
</div>
