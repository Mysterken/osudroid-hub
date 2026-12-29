<script lang="ts">
	import { fromAction } from 'svelte/attachments';
	import { m } from '#lib/paraglide/messages.js';
	import { formatDateTime, formatNumber, formatPercent } from '#lib/utils/format.ts';
	import blackCubePattern from '#lib/assets/backgrounds/black_cube_pattern.webp';
	import { ChevronDownIcon } from '@lucide/svelte';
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

	let isOpen = $state(false);

	let scoreLine = $derived(
		`${formatNumber(score)} / ${formatNumber(combo)}x / ${m.miss_count({ count: miss })}`
	);
	let calculatedAccuracy = $derived(formatPercent(accuracy * 100));
	let formattedPP = $derived(pp ? Math.round(pp) : 0);
	let weighted = $derived(playUtils.calculateRawPP(pp, index + 1));

	let { songArtist, songTitle, mapper, difficulty } = $derived(
		playUtils.convertTitleToBeatmapMetadata(filename)
	);

	let backgroundImg = $derived(
		beatmap?.beatmapset?.covers?.cover
			? // Darker behind the grade, so that its colour reads on any artwork
				`linear-gradient(to right, rgba(0, 0, 0, 0.5) 3.5rem, transparent 7rem), linear-gradient(rgba(0, 0, 0, 0.62), rgba(0, 0, 0, 0.62)), url(${beatmap.beatmapset.covers.cover})`
			: `url(${blackCubePattern})`
	);

	// Small icons once there are too many for a phone row
	let iconSize = $derived(mods.length > 3 ? 22 : 28);
</script>

{#snippet modIcons(size: number)}
	<div class="mods flex shrink-0 items-center gap-0.5 [&:not(:has(*))]:hidden">
		{#each mods as mod, i (i)}
			<ModIcon {size} length={mods.length} {mod} />
		{/each}
	</div>
{/snippet}

<div
	class="top-play relative overflow-hidden rounded-lg border border-white/15 bg-cover bg-center text-left"
	style="background-image: {backgroundImg}; text-shadow: 1px 1px 2px rgba(0, 0, 0, 0.6);"
>
	<span
		class="counter absolute top-0 left-0 z-10 flex size-7 items-center justify-center rounded-br-md bg-[#E5E5E5] text-sm font-bold text-black"
		style="text-shadow: none;"
	>
		{index + 1}
	</span>

	<div class="relative">
		<div
			class="grid h-33 cursor-pointer grid-cols-[3.25rem_minmax(0,1fr)_auto] grid-rows-[minmax(0,1fr)_auto] gap-x-2 py-2 pr-2.5 desktop-sm:h-28 desktop-sm:grid-cols-[4.5rem_minmax(0,1fr)_auto_8rem] desktop-sm:grid-rows-1 desktop-sm:items-center desktop-sm:pr-5 hover:bg-white/5"
			role="button"
			tabindex="0"
			onclick={() => openModal(beatmap, play)}
			onkeydown={(e) => {
				if (e.key !== 'Enter' && e.key !== ' ') return;
				e.preventDefault();
				openModal(beatmap, play);
			}}
		>
			<LetterRank
				bright
				{rank}
				sx="row-span-2 self-center text-center text-3xl font-extrabold desktop-sm:row-span-1"
			/>

			<div class="min-w-0 self-center">
				<h3
					class="line-clamp-2 text-base leading-5 font-bold break-words text-white desktop-sm:line-clamp-1 desktop-sm:text-xl desktop-sm:leading-7"
					title={songTitle}
				>
					{songTitle}
				</h3>
				<div class="desktop-sm:flex desktop-sm:items-baseline desktop-sm:gap-3">
					<p class="truncate text-xs text-gray-100 desktop-sm:text-sm">{songArtist}</p>
					<p class="truncate text-xs font-semibold text-yellow-300 desktop-sm:text-sm">
						[{difficulty}]
					</p>
				</div>
				<p class="hidden truncate text-sm text-gray-100 desktop-sm:block">{scoreLine}</p>
			</div>

			<div class="hidden flex-col items-end gap-1 desktop-sm:flex">
				<p class="font-bold text-white">{calculatedAccuracy}</p>
				{@render modIcons(32)}
			</div>

			<div class="text-right">
				<p
					class="text-2xl leading-7 font-extrabold text-white desktop-sm:text-3xl desktop-sm:leading-9"
					{@attach fromAction(tooltip, () => ({ text: pp?.toFixed(2) + 'pp' }))}
				>
					{formattedPP}pp
				</p>
				<p class="text-xs text-gray-100 desktop-sm:hidden">{calculatedAccuracy}</p>
				<p
					class="text-xs text-gray-200"
					{@attach fromAction(tooltip, () => ({ text: weighted.toFixed(2) + 'pp' }))}
				>
					{m.weighted_pp({ pp: Math.round(weighted) })}
				</p>
			</div>

			<div class="col-span-2 flex min-w-0 items-center gap-2 pr-8 tablet-sm:pr-0 desktop-sm:hidden">
				{#if mods.length > 0}{@render modIcons(iconSize)}{/if}
				<p class="truncate text-[11px] text-gray-100 phone-sm:text-xs">{scoreLine}</p>
			</div>
		</div>

		<!-- Beside the card's own button, not inside it -->
		<button
			type="button"
			class="absolute right-1 bottom-2 flex size-8 items-center justify-center rounded-md text-gray-200 tablet-sm:hidden"
			aria-label={m.toggle_details()}
			aria-expanded={isOpen}
			onclick={() => (isOpen = !isOpen)}
		>
			<ChevronDownIcon size={20} class="transition-transform {isOpen ? 'rotate-180' : ''}" />
		</button>
	</div>

	{#if isOpen}
		<div
			class="border-t border-white/15 bg-black/50 px-3 py-2 text-xs text-gray-100 tablet-sm:hidden"
		>
			<p class="text-sm font-bold break-words text-white">{songTitle}</p>
			<p class="break-words">{songArtist} [{difficulty}]{mapper ? ` · ${mapper}` : ''}</p>
			<p>{scoreLine}</p>
			<p>
				{pp?.toFixed(2) ?? 0}pp · {m.weighted_pp({ pp: weighted.toFixed(2) })}
				{#if play?.PlayedDate}
					· {formatDateTime(play.PlayedDate)}
				{/if}
			</p>
		</div>
	{/if}
</div>
