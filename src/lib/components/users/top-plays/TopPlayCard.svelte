<script lang="ts">
	import { fromAction } from 'svelte/attachments';
	import { m } from '#lib/paraglide/messages.js';
	import { formatNumber, formatPercent } from '#lib/utils/format.ts';
	import blackCubePattern from '#lib/assets/backgrounds/black_cube_pattern.webp';
	import { tooltip } from '#lib/actions/tooltip.ts';
	import { playUtils } from '#lib/utils/playUtils.ts';
	import { fitStyle, textEms } from '#lib/utils/textFit.ts';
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

	let scoreLine = $derived(
		`${formatNumber(score)} / ${formatNumber(combo)}x / ${m.miss_count({ count: miss })}`
	);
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
				16 + // gaps
				textEms(rank ?? '', true) * 16 +
				textEms(calculatedAccuracy) * 11 +
				textEms(formattedPP, true) * 15 +
				modRowMinWidth(mods)
		)
	);

	function open() {
		openModal(beatmap, play, weighted);
	}
</script>

<div
	class="top-play relative grid h-full cursor-pointer grid-rows-[1fr_auto] overflow-hidden rounded-lg border border-white/15 bg-[#262626] text-left [text-shadow:1px_1px_2px_rgba(0,0,0,0.6)] desktop-sm:min-h-18 desktop-sm:grid-cols-[4rem_minmax(0,1fr)_auto_7rem] desktop-sm:grid-rows-1 desktop-sm:items-center desktop-sm:gap-x-4 desktop-sm:pr-4"
	role="button"
	tabindex="0"
	onclick={open}
	onkeydown={(e) => {
		if (e.key !== 'Enter' && e.key !== ' ') return;
		e.preventDefault();
		open();
	}}
>
	<!-- Behind the upper part on a phone or tablet, behind the whole card on a desktop -->
	<div
		class="absolute inset-x-0 top-0 bottom-[30px] bg-cover bg-center desktop-sm:bottom-0"
		style="background-image: linear-gradient(rgba(0, 0, 0, 0.62), rgba(0, 0, 0, 0.62)), {artwork};"
		aria-hidden="true"
	></div>
	<!-- Darker behind the grade, so that its colour reads on any artwork -->
	<div
		class="absolute inset-y-0 left-0 hidden w-28 bg-linear-to-r from-black/50 from-50% to-transparent desktop-sm:block"
		aria-hidden="true"
	></div>

	<span
		class="counter absolute top-0 left-0 z-10 flex size-[22px] items-center justify-center rounded-br-md bg-[#E5E5E5] text-xs font-bold text-black [text-shadow:none]"
	>
		{index + 1}
	</span>

	<LetterRank
		bright
		{rank}
		sx="relative hidden text-center text-3xl font-extrabold desktop-sm:block"
	/>

	<div
		class="relative min-w-0 self-center py-[7px] pr-2 pl-7 [container-type:inline-size] desktop-sm:px-0"
	>
		<h3
			class="text-[length:clamp(13px,100cqi/var(--ems),15px)] leading-[19px] font-bold wrap-anywhere text-white desktop-sm:text-[length:clamp(14px,100cqi/var(--ems),17px)] desktop-sm:leading-[22px]"
			style={fitStyle([songTitle, true])}
		>
			{songTitle}
		</h3>
		<p
			class="mt-0.5 text-[length:clamp(11px,100cqi/var(--ems),12px)] leading-4 wrap-anywhere text-gray-200"
			style={fitStyle([`${songArtist} `], [`[${difficulty}]`, true])}
		>
			{songArtist}
			<span class="font-semibold text-yellow-300">[{difficulty}]</span>
		</p>
	</div>

	<!-- Phone and tablet -->
	<div
		class="relative flex h-[30px] min-w-0 items-center gap-1 px-1.5 whitespace-nowrap phone-lg:gap-1.5 phone-lg:px-2 [container-type:inline-size] desktop-sm:hidden"
	>
		<LetterRank bright {rank} sx="shrink-0 text-base font-bold" />
		<ModRow {mods} />
		<p
			class="shrink-0 text-[length:clamp(8px,(100cqi-var(--rest))/var(--ems),11px)] text-gray-300 tabular-nums"
			style="{fitStyle([scoreLine])}; --rest: {stripRest}px"
		>
			{scoreLine}
		</p>
		<p class="ml-auto shrink-0 text-[11px] text-gray-300 phone-lg:text-xs">{calculatedAccuracy}</p>
		<p class="shrink-0 text-[15px] font-extrabold text-white phone-lg:text-base">{formattedPP}</p>
	</div>

	<!-- Desktop -->
	<div class="relative hidden flex-col items-end gap-1 whitespace-nowrap desktop-sm:flex">
		<div class="flex items-center gap-2">
			<ModRow {mods} />
			<p class="text-sm font-bold text-white">{calculatedAccuracy}</p>
		</div>
		<p class="text-xs text-gray-200 tabular-nums">{scoreLine}</p>
	</div>
	<div class="relative hidden text-right whitespace-nowrap desktop-sm:block">
		<p
			class="text-2xl leading-7 font-extrabold text-white"
			{@attach fromAction(tooltip, () => ({ text: `${pp?.toFixed(2) ?? 0}pp` }))}
		>
			{formattedPP}
		</p>
		<p
			class="text-[11px] text-gray-200"
			{@attach fromAction(tooltip, () => ({ text: `${weighted.toFixed(2)}pp` }))}
		>
			{m.weighted_pp({ pp: Math.round(weighted) })}
		</p>
	</div>
</div>
