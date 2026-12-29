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
		openModal: (
			beatmap: BeatmapExtended | null | undefined,
			play?: Play | null,
			weighted?: number
		) => void;
	} = $props();

	// Two columns on a tablet: the first step shows six there, so no hole is left. The sixth card
	// is always rendered and hidden by width, so nothing moves once the page is up.
	const isFirstStep = $derived(itemsToShow === 5);
</script>

<h2 class="sr-only">{m.top_plays()}</h2>
<div class="flex flex-col gap-2">
	<div
		class="grid grid-cols-1 gap-2 tablet-sm:grid-cols-2 tablet-sm:gap-2.5 desktop-sm:grid-cols-1 desktop-sm:gap-2"
	>
		{#each topPlays.slice(0, isFirstStep ? 6 : itemsToShow) as topPlay, index (index)}
			<div
				class={isFirstStep && index === 5 ? 'hidden tablet-sm:block desktop-sm:hidden' : 'min-w-0'}
			>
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
			</div>
		{/each}
	</div>

	<!-- With six plays or fewer, a tablet already shows them all -->
	<div
		class={isFirstStep && topPlays.length === 6
			? 'contents tablet-sm:hidden desktop-sm:contents'
			: 'contents'}
	>
		<ShowMoreButton steps={[5, 25, 50]} totalItems={topPlays.length} bind:itemsToShow />
	</div>
</div>
