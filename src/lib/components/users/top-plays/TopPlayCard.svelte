<script lang="ts">
	import { fromAction } from 'svelte/attachments';
	import { m } from '#lib/paraglide/messages.js';
	import { formatNumber, formatPercent } from '#lib/utils/format.ts';
	import blackCubePattern from '#lib/assets/backgrounds/black_cube_pattern.webp';
	import { tooltip } from '#lib/actions/tooltip.ts';
	import { playUtils } from '#lib/utils/playUtils.ts';
	import { fitStyle, textEms, wrapEms } from '#lib/utils/textFit.ts';
	import { modRowMinWidth, modRowWidth } from '#lib/utils/modRow.ts';
	import ModRow from '#lib/components/users/ModRow.svelte';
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
		openModal: (
			beatmap: BeatmapExtended | null | undefined,
			play?: Play | null,
			weighted?: number
		) => void;
	} = $props();

	let scoreParts = $derived([
		formatNumber(score),
		`${formatNumber(combo)}x`,
		m.miss_count({ count: miss })
	]);
	let scoreLine = $derived(scoreParts.join(' / '));
	let calculatedAccuracy = $derived(formatPercent(accuracy * 100));
	let formattedPP = $derived(`${pp ? Math.round(pp) : 0}pp`);
	let weighted = $derived(playUtils.calculateRawPP(pp, index + 1));

	let { songArtist, songTitle, difficulty } = $derived(
		playUtils.convertTitleToBeatmapMetadata(filename)
	);

	let cover = $derived(beatmap?.beatmapset?.covers?.cover);
	let artwork = $derived(cover ? `url(${cover})` : `url(${blackCubePattern})`);

	// What stands beside the score line in a phone's strip, mods at their smallest: the line keeps
	// its size for as long as the icons can give way
	let stripRest = $derived(
		Math.ceil(
			16 + // padding
				10 + // after the mods
				6 + // before the accuracy
				12 + // before the pp
				textEms(calculatedAccuracy, true) * 12 +
				textEms(formattedPP, true) * 16 +
				modRowMinWidth(mods)
		)
	);

	// How narrow the box may be for a name to take so many lines: the font sizes follow from these
	// in the style below
	let widths = $derived(
		[
			`--t1: ${wrapEms(1, [songTitle, true])}`,
			`--t2: ${wrapEms(2, [songTitle, true])}`,
			`--a1: ${wrapEms(1, [songArtist])}`,
			`--d1: ${wrapEms(1, [`[${difficulty}]`, true])}`
		].join('; ')
	);

	function open() {
		openModal(beatmap, play, weighted);
	}
</script>

<div
	class="top-play relative grid h-full min-h-[102px] cursor-pointer grid-rows-[1fr_auto] overflow-hidden rounded-lg border border-[#E5E5E5] bg-[#E5E5E5] text-left [text-shadow:1px_1px_2px_rgba(0,0,0,0.6)] @min-[39rem]/list:min-h-[120px] @min-[39rem]/list:grid-cols-[4.5rem_minmax(0,1fr)_auto_auto] @min-[39rem]/list:grid-rows-1 @min-[39rem]/list:items-center @min-[39rem]/list:gap-x-3 @min-[39rem]/list:bg-[#3d3d3d] @min-[39rem]/list:pr-4"
	role="button"
	tabindex="0"
	onclick={open}
	onkeydown={(e) => {
		if (e.key !== 'Enter' && e.key !== ' ') return;
		e.preventDefault();
		open();
	}}
>
	<!-- The upper part of a narrow card, the whole of a wide one -->
	<div
		class="relative col-start-1 row-start-1 flex min-w-0 items-center self-stretch @min-[39rem]/list:contents"
	>
		<div
			class="absolute inset-0 bg-cover bg-center"
			style="background-image: linear-gradient(rgba(0, 0, 0, 0.62), rgba(0, 0, 0, 0.62)), {artwork};"
			aria-hidden="true"
		></div>
		<!-- Darker behind the grade, so that its colour reads on any artwork -->
		<div
			class="absolute inset-y-0 left-0 hidden w-32 bg-linear-to-r from-black/50 from-50% to-transparent @min-[39rem]/list:block"
			aria-hidden="true"
		></div>

		<LetterRank
			bright
			{rank}
			sx="relative ml-9 w-7 shrink-0 text-center text-[26px] leading-none font-bold [text-shadow:0_1px_4px_rgba(0,0,0,0.8)] @min-[39rem]/list:ml-0 @min-[39rem]/list:w-auto @min-[39rem]/list:text-4xl @min-[39rem]/list:leading-normal @min-[39rem]/list:font-extrabold @min-[46rem]/list:text-5xl"
		/>

		<div
			class="relative min-w-0 flex-1 py-0.5 pr-2 pl-2.5 [container-type:inline-size] @min-[39rem]/list:px-0 @min-[39rem]/list:py-2"
			style={widths}
		>
			<h3 class="title font-bold wrap-anywhere text-white">{songTitle}</h3>
			<p class="artist wrap-anywhere text-gray-200">{songArtist}</p>
			<p class="difficulty font-semibold wrap-anywhere text-yellow-300">[{difficulty}]</p>
		</div>
	</div>

	<span
		class="counter absolute top-0 left-0 z-10 flex size-[22px] items-center justify-center rounded-br-md bg-[#E5E5E5] text-xs font-bold text-black [text-shadow:none] @min-[39rem]/list:size-7 @min-[39rem]/list:text-sm"
	>
		{index + 1}
	</span>

	<!-- Narrow card. A strip too crowded for one line puts the accuracy and pp under the rest -->
	<div
		class="strip relative flex min-h-[30px] min-w-0 flex-wrap items-center gap-x-1.5 bg-[#E5E5E5] px-2 whitespace-nowrap text-black [text-shadow:none] [container-type:inline-size] phone-lg:px-3 @min-[39rem]/list:hidden"
	>
		<!-- Wraps only once the icons at their smallest and the score at its smallest do not fit -->
		<div
			class="flex flex-1 items-center"
			style="{fitStyle([scoreLine])}; flex-basis: calc({modRowMinWidth(
				mods
			)}px + 12px + var(--ems) * 10px)"
		>
			{#if modRowMinWidth(mods) > 0}
				<span
					class="mr-2.5 flex w-0 grow"
					style="min-width: {modRowMinWidth(mods)}px; max-width: {modRowWidth(mods, false)}px"
				>
					<ModRow {mods} class="w-full !justify-start" />
				</span>
			{/if}
			<p
				class="score shrink-0 text-[length:clamp(10px,(100cqi-var(--rest))/var(--ems),11px)] text-[#505050] tabular-nums"
				style="--rest: {stripRest}px"
			>
				{scoreLine}
			</p>
		</div>
		<p class="ml-auto flex shrink-0 items-baseline gap-3">
			<span class="accuracy text-[12px] font-semibold">{calculatedAccuracy}</span>
			<span class="pp text-[16px] font-bold">{formattedPP}</span>
		</p>
	</div>

	<!-- Wide card -->
	<div class="relative hidden flex-col items-end gap-1 whitespace-nowrap @min-[39rem]/list:flex">
		<div class="flex items-center gap-2">
			<span
				class="flex justify-end"
				style="width: min({modRowWidth(mods, true)}px, max(190px, 34cqi))"
			>
				<ModRow {mods} wide class="w-full" />
			</span>
			<p class="text-base font-bold text-white">{calculatedAccuracy}</p>
		</div>
		<p class="score text-xs text-gray-200 tabular-nums @min-[46rem]/list:text-[13px]">
			{scoreLine}
		</p>
	</div>
	<p
		class="relative hidden min-w-20 text-right text-[28px] leading-10 font-extrabold whitespace-nowrap text-white @min-[39rem]/list:block @min-[46rem]/list:min-w-28 @min-[46rem]/list:text-[34px]"
		{@attach fromAction(tooltip, () => ({ text: `${pp?.toFixed(2) ?? 0}pp` }))}
	>
		{formattedPP}
	</p>
</div>

<style>
	/*
	 * A narrow card. Names wrap at their normal size; they only get smaller when that keeps the card
	 * at its height, and a size which would still not fit is skipped.
	 */
	.title {
		--fit: calc(100cqi / var(--t2));
		font-size: min(15px, var(--fit) + max(0px, (13px - var(--fit)) * 1000));
		line-height: 18px;
	}

	/* Under a title of one line these may take two; under two lines of title they try for one */
	.artist,
	.difficulty {
		--one: calc(100cqi / var(--a1));
		font-size: min(
			12px,
			var(--one) + max(0px, (11px - var(--one)) * 1000) +
				max(0px, (100cqi - var(--t1) * 15px) * 1000)
		);
		line-height: 15px;
	}

	.difficulty {
		--one: calc(100cqi / var(--d1));
	}

	/* A wide card has room for any name at full size */
	@container list (min-width: 39rem) {
		.title {
			font-size: 18px;
			line-height: 22px;
		}

		.artist,
		.difficulty {
			font-size: 14px;
			line-height: 18px;
		}
	}
</style>
