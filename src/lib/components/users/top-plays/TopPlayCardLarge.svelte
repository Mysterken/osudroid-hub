<script lang="ts">
	import { m } from '#lib/paraglide/messages.js';
	import { formatNumber, formatPercent } from '#lib/utils/format.ts';
	import blackCubePattern from '#lib/assets/backgrounds/black_cube_pattern.webp';
	import { tooltip } from '#lib/actions/tooltip.ts';
	import { playUtils } from '#lib/utils/playUtils.ts';
	import ModIcon from '#lib/components/ui/ModIcon.svelte';
	import LetterRank from '#lib/components/ui/LetterRank.svelte';
	import type { BeatmapExtended } from '#lib/models/osuApi/beatmap.ts';
	import type { Play } from '#lib/models/play.ts';

	let {
		index,
		filename,
		mods,
		score,
		combo,
		rank,
		miss,
		accuracy,
		pp,
		beatmap,
		play,
		openModal
	}: {
		index: number;
		filename: string;
		mods: (string | { acronym: string })[];
		score: number;
		combo: number;
		rank: string;
		miss: number;
		accuracy: number;
		pp: number | null;
		beatmap?: BeatmapExtended | null;
		play?: Play | null;
		openModal: (beatmap: BeatmapExtended | null | undefined, play?: Play | null) => void;
	} = $props();

	let formattedScore = $derived(formatNumber(score));
	let formattedCombo = $derived(formatNumber(combo));
	let calculatedAccuracy = $derived(formatPercent(accuracy * 100));
	let formattedPP = $derived(pp ? Math.round(pp) : 0);
	let rawPP = $derived(Math.round(playUtils.calculateRawPP(pp, index + 1)));

	let { songArtist, songTitle, difficulty } = $derived(
		playUtils.convertTitleToBeatmapMetadata(filename)
	);

	let tooltipText = $derived(songTitle);
	let titleElement: HTMLHeadingElement;

	let backgroundImg = $derived(
		beatmap?.beatmapset?.covers?.cover
			? `linear-gradient(rgba(0, 0, 0, 0.6), rgba(0, 0, 0, 0.6)), url(${beatmap.beatmapset.covers.cover})`
			: `url(${blackCubePattern})`
	);

	function checkOverflow(el: HTMLElement) {
		if (!el) return;
		const showTooltip = el.scrollHeight > el.clientHeight || el.scrollWidth > el.clientWidth;
		if (showTooltip) {
			tooltipText = songTitle;
		} else {
			tooltipText = '';
		}
	}
</script>

<div
	class="
	top-play
	flex
	card
	border-color rounded-[5px] border border-[#E5E5E5]
	w-full h-30
	transition-transform transform hover:scale-[1.01] hover:opacity-95 duration-200"
	style="background-image: {backgroundImg}; background-size: cover; background-position: center;"
>
	<div
		class="
			flex counter
			bg-[#E5E5E5]
			size-9
			min-w-9
			rounded-tl-[4px] rounded-br-[5px]
			text-black text-xl font-bold
			items-center justify-center"
	>
		<span>{index + 1}</span>
	</div>

	<div
		class="flex grow items-center justify-center gap-2.5 mx-5"
		role="button"
		tabindex="0"
		onclick={() => openModal(beatmap, play)}
		onkeydown={(e) => e.key === 'Enter' && openModal(beatmap, play)}
	>
		<LetterRank {rank} sx="text-5xl font-bold min-w-[60px]" />

		<div class="text-left pl-2.5" style="text-shadow: 1px 1px 2px rgba(0, 0, 0, 0.5);">
			<div class="flex h-14 items-center">
				<h2
					bind:this={titleElement}
					class="text-xl line-clamp-2 wrap-break-word"
					onmouseenter={() => checkOverflow(titleElement)}
					use:tooltip={{ text: tooltipText }}
				>
					{songTitle}
				</h2>
			</div>

			<div class="mt-1">
				<p class="leading-4 text-sm italic">{songArtist}</p>
				<p class="leading-3 text-[#E69F00] text-sm italic">{difficulty}</p>
			</div>

			<div>
				<p class="text-sm">
					{formattedScore} / {formattedCombo}x / {m.miss_count({ count: miss })}
				</p>
			</div>
		</div>

		<div class="flex flex-col text-right h-full items-center justify-center py-2.5 ml-auto">
			<p class="absolute text-xl font-bold self-end">{calculatedAccuracy}</p>

			<div class="flex gap-px mt-auto">
				{#each mods as mod (mod)}
					<ModIcon size={42} length={mods.length} {mod} />
				{/each}
			</div>
		</div>
	</div>

	<div
		class="relative flex flex-col justify-center p-2.5 ml-auto min-w-30 bg-[#000000]/40 rounded-tr-[5px] rounded-br-[5px]"
	>
		<p
			class="absolute left-1/2 -translate-x-1/2 text-xl font-bold"
			use:tooltip={{ text: pp?.toFixed(2) + 'pp' }}
		>
			{formattedPP}<span class="text-[#A7A3A3]">pp</span>
		</p>
		<p
			class="mt-auto self-end"
			use:tooltip={{ text: playUtils.calculateRawPP(pp, index + 1).toFixed(2) + 'pp' }}
		>
			({rawPP}<span class="text-[#A7A3A3]">pp</span>)
		</p>
	</div>
</div>
