<script lang="ts">
	import { fromAction } from 'svelte/attachments';
	import { m } from '#lib/paraglide/messages.js';
	import { formatNumber, formatPercent } from '#lib/utils/format.ts';
	import blackCubePattern from '#lib/assets/backgrounds/black_cube_pattern.webp';
	import { tooltip } from '#lib/actions/tooltip.ts';
	import { playUtils } from '#lib/utils/playUtils.ts';
	import { fitStyle, textEms, wrapEms } from '#lib/utils/textFit.ts';
	import { modRowMinWidth } from '#lib/utils/modRow.ts';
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
	// Without the spaces in a strip, where every pixel counts
	let stripScore = $derived(scoreParts.join('/'));
	let calculatedAccuracy = $derived(formatPercent(accuracy * 100));
	let formattedPP = $derived(`${pp ? Math.round(pp) : 0}pp`);
	let weighted = $derived(playUtils.calculateRawPP(pp, index + 1));

	let { songArtist, songTitle, difficulty } = $derived(
		playUtils.convertTitleToBeatmapMetadata(filename)
	);

	let cover = $derived(beatmap?.beatmapset?.covers?.cover);
	let artwork = $derived(cover ? `url(${cover})` : `url(${blackCubePattern})`);

	// What the rest of a phone's strip takes, so that the score line gets exactly what is left
	let stripRest = $derived(
		Math.ceil(
			12 + // padding
				12 + // gaps
				textEms(rank ?? '', true) * 19 +
				textEms(calculatedAccuracy) * 11 +
				textEms(formattedPP, true) * 15 +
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
	class="top-play relative grid h-full min-h-[102px] cursor-pointer grid-rows-[1fr_auto] overflow-hidden rounded-lg border border-[#555] bg-[#3d3d3d] text-left [text-shadow:1px_1px_2px_rgba(0,0,0,0.6)] @min-[39rem]/list:min-h-[120px] @min-[39rem]/list:grid-cols-[4.5rem_minmax(0,1fr)_auto_auto] @min-[39rem]/list:grid-rows-1 @min-[39rem]/list:items-center @min-[39rem]/list:gap-x-3 @min-[39rem]/list:pr-4"
	role="button"
	tabindex="0"
	onclick={open}
	onkeydown={(e) => {
		if (e.key !== 'Enter' && e.key !== ' ') return;
		e.preventDefault();
		open();
	}}
>
	<!-- Behind the upper part of a narrow card, behind the whole of a wide one -->
	<div
		class="absolute inset-x-0 top-0 bottom-[30px] bg-cover bg-center @min-[39rem]/list:bottom-0"
		style="background-image: linear-gradient(rgba(0, 0, 0, 0.62), rgba(0, 0, 0, 0.62)), {artwork};"
		aria-hidden="true"
	></div>
	<!-- Darker behind the grade, so that its colour reads on any artwork -->
	<div
		class="absolute inset-y-0 left-0 hidden w-32 bg-linear-to-r from-black/50 from-50% to-transparent @min-[39rem]/list:block"
		aria-hidden="true"
	></div>

	<span
		class="counter absolute top-0 left-0 z-10 flex size-[22px] items-center justify-center rounded-br-md bg-[#E5E5E5] text-xs font-bold text-black [text-shadow:none] @min-[39rem]/list:size-7 @min-[39rem]/list:text-sm"
	>
		{index + 1}
	</span>

	<LetterRank
		bright
		{rank}
		sx="relative hidden text-center text-4xl font-extrabold @min-[39rem]/list:block @min-[46rem]/list:text-5xl"
	/>

	<div
		class="relative min-w-0 self-center py-px pr-2 pl-7 [container-type:inline-size] @min-[39rem]/list:px-0 @min-[39rem]/list:py-2"
		style={widths}
	>
		<h3 class="title font-bold wrap-anywhere text-white">{songTitle}</h3>
		<p class="artist wrap-anywhere text-gray-200">{songArtist}</p>
		<p class="difficulty font-semibold wrap-anywhere text-yellow-300">[{difficulty}]</p>
	</div>

	<!-- Narrow card -->
	<div
		class="strip relative flex h-[30px] min-w-0 items-center gap-[3px] border-t border-[#555] bg-[#3d3d3d] px-1.5 whitespace-nowrap [container-type:inline-size] phone-lg:gap-1.5 phone-lg:px-2 @min-[39rem]/list:hidden"
	>
		<LetterRank bright {rank} sx="shrink-0 text-[19px] font-bold" />
		<ModRow {mods} />
		<p
			class="shrink-0 text-[length:clamp(10px,(100cqi-var(--rest))/var(--ems),11px)] text-gray-200 tabular-nums"
			style="{fitStyle([stripScore])}; --rest: {stripRest}px"
		>
			{stripScore}
		</p>
		<p class="ml-auto shrink-0 text-[11px] text-gray-200 phone-lg:text-xs">{calculatedAccuracy}</p>
		<p class="shrink-0 text-[15px] font-extrabold text-white phone-lg:text-base">{formattedPP}</p>
	</div>

	<!-- Wide card -->
	<div class="relative hidden flex-col items-end gap-1 whitespace-nowrap @min-[39rem]/list:flex">
		<div class="flex items-center gap-2">
			<ModRow {mods} wide />
			<p class="text-base font-bold text-white">{calculatedAccuracy}</p>
		</div>
		<p class="text-xs text-gray-200 tabular-nums @min-[46rem]/list:text-[13px]">{scoreLine}</p>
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
