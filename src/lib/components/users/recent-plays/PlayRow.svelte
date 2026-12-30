<script lang="ts">
	import { fromAction } from 'svelte/attachments';
	import { m } from '#lib/paraglide/messages.js';
	import { formatDate, formatDateTime, formatNumber, formatPercent } from '#lib/utils/format.ts';
	import { getLocale } from '#lib/paraglide/runtime.js';
	import { tooltip } from '#lib/actions/tooltip.ts';
	import { playUtils } from '#lib/utils/playUtils.ts';
	import { textEms, wrapEms } from '#lib/utils/textFit.ts';
	import { modRowMinWidth, modRowWidth } from '#lib/utils/modRow.ts';
	import LetterRank from '#lib/components/ui/LetterRank.svelte';
	import ModRow from '#lib/components/users/ModRow.svelte';
	import type { Play } from '#lib/models/play.ts';
	import type { BeatmapExtended } from '#lib/models/osuApi/beatmap.ts';

	const BAND_ICON = 26;

	let {
		play,
		beatmap,
		variant = 'recent',
		showPp = true,
		onopen
	}: {
		play: Play;
		beatmap?: BeatmapExtended | null;
		/** `recent` stands under month headings; `firsts` does not, so its short date has the year. */
		variant?: 'recent' | 'firsts';
		/** False where the play's own pp cannot be trusted. */
		showPp?: boolean;
		onopen: () => void;
	} = $props();

	let { songArtist, songTitle, difficulty } = $derived(
		playUtils.convertTitleToBeatmapMetadata(play.Filename.replaceAll('_', ' '))
	);
	let covers = $derived(beatmap?.beatmapset?.covers);
	let accuracy = $derived(formatPercent(play.MapAccuracy * 100));
	let date = $derived(play.PlayedDate ? new Date(play.PlayedDate) : null);
	let shortDateTime = $derived(
		date && !Number.isNaN(date.getTime())
			? new Intl.DateTimeFormat(getLocale(), {
					month: 'short',
					day: 'numeric',
					hour: 'numeric',
					minute: '2-digit'
				}).format(date)
			: m.unknown_date()
	);
	let when = $derived(
		variant === 'recent'
			? shortDateTime
			: play.PlayedDate
				? formatDate(play.PlayedDate)
				: m.unknown_date()
	);
	// A phone's row has room for the day only; the heading above has the year
	let day = $derived(
		variant === 'recent' && date && !Number.isNaN(date.getTime())
			? new Intl.DateTimeFormat(getLocale(), { month: 'short', day: 'numeric' }).format(date)
			: when
	);
	let score = $derived(formatNumber(play.MapScore));
	let comboLine = $derived(
		`${formatNumber(play.MapCombo)}x / ${m.miss_count({ count: play.MapMiss })}`
	);
	let fullDate = $derived(play.PlayedDate ? formatDateTime(play.PlayedDate) : '');
	// Only the play's own figure: nothing is estimated, and no dash stands in for a missing one
	let pp = $derived(showPp && play.MapPP && play.MapPP > 0 ? `${Math.round(play.MapPP)}pp` : null);
	// How narrow the box may be for a name to take one line: the font sizes follow from these in
	// the style below. The date stands at the end of the title's line
	let widths = $derived(
		[
			`--date: ${Math.ceil(textEms(day) * 11)}px`,
			`--t1: ${wrapEms(1, [songTitle, true])}`,
			`--a1: ${wrapEms(1, [songArtist])}`,
			`--d1: ${wrapEms(1, [`[${difficulty}]`, true])}`
		].join('; ')
	);
</script>

<div
	class="{variant === 'recent'
		? 'recent-play'
		: 'first-place'} group grid min-h-[92px] cursor-pointer grid-cols-[60px_minmax(0,1fr)] grid-rows-[minmax(67px,1fr)_25px] overflow-hidden rounded-lg bg-[#E5E5E5] text-left transition-colors hover:bg-[#d8d8d8] @min-[39rem]/list:min-h-[88px] @min-[39rem]/list:grid-cols-[150px_minmax(0,1fr)] @min-[39rem]/list:grid-rows-1 @min-[39rem]/list:hover:bg-[#c9c9c9]"
	role="button"
	tabindex="0"
	onclick={onopen}
	onkeydown={(e) => {
		if (e.key !== 'Enter' && e.key !== ' ') return;
		e.preventDefault();
		onopen();
	}}
>
	<!-- The song's artwork, darkened, with the grade on it. Without artwork, the dark block alone -->
	<div class="art relative bg-[#222]">
		{#if covers?.list}
			<picture>
				<source media="(min-width: 648px)" srcset={covers.card} />
				<img
					src={covers.list}
					alt=""
					loading="lazy"
					decoding="async"
					class="absolute inset-0 size-full object-cover"
					onerror={(e) => ((e.currentTarget as HTMLImageElement).style.display = 'none')}
				/>
			</picture>
		{/if}
		<!-- One even layer, dark enough for every grade colour on white artwork -->
		<div class="absolute inset-0 bg-black/70"></div>
		<LetterRank
			bright
			rank={play.MapRank || 'S'}
			sx="relative flex h-full items-center justify-center text-[26px] font-bold [text-shadow:0_1px_3px_#000] @min-[39rem]/list:text-3xl @min-[39rem]/list:font-extrabold"
		/>
	</div>

	<div class="flex min-w-0 [container-type:inline-size]">
		<div
			class="flex min-w-0 flex-1 px-2 pt-[3px] phone-lg:px-3 @min-[39rem]/list:items-center @min-[39rem]/list:gap-3 @min-[39rem]/list:py-1 @min-[39rem]/list:pr-4 @min-[39rem]/list:pl-4 @min-[46rem]/list:pr-8"
			style={widths}
		>
			<div
				class="flex min-w-0 flex-1 flex-col [container-type:inline-size] @min-[39rem]/list:justify-center"
			>
				<div class="flex items-baseline gap-2">
					<h3 class="title min-w-0 flex-1 font-bold wrap-anywhere text-black">{songTitle}</h3>
					<p
						class="date relative shrink-0 text-[11px] leading-none whitespace-nowrap text-[#505050] @min-[39rem]/list:hidden"
						{@attach fromAction(tooltip, () => ({ text: fullDate }))}
					>
						<span aria-hidden="true">{day}</span>
						<span class="sr-only">{fullDate || day}</span>
					</p>
				</div>
				<!-- On a narrow row the score stands beside the names, both centred in what the title leaves -->
				<div
					class="flex flex-1 items-center gap-2 @min-[39rem]/list:block @min-[39rem]/list:flex-none"
				>
					<div class="min-w-0 flex-1 [container-type:inline-size]">
						<p class="artist wrap-anywhere text-[#3A3A3A]">{songArtist}</p>
						<p class="difficulty font-semibold wrap-anywhere text-[#505050]">[{difficulty}]</p>
					</div>
					<p
						class="score my-0.5 shrink-0 text-right text-[11px] leading-[14px] whitespace-nowrap text-[#505050] tabular-nums @min-[39rem]/list:hidden"
					>
						<span class="block">{score}</span>
						<span class="block">{comboLine}</span>
					</p>
				</div>
			</div>

			<!-- Wide row -->
			<div class="hidden shrink-0 flex-col items-end whitespace-nowrap @min-[39rem]/list:flex">
				<span
					class="flex justify-end"
					style="width: min({modRowWidth(play.Mods, true)}px, max(180px, 36cqi))"
				>
					<ModRow mods={play.Mods} wide class="w-full" />
				</span>
				<p class="score text-[13px] leading-[18px] text-[#505050] tabular-nums">
					{score} / {comboLine}
				</p>
				<p
					class="text-[13px] leading-[18px] text-[#505050]"
					{@attach fromAction(tooltip, () => ({ text: fullDate }))}
				>
					{when}
				</p>
			</div>
			<!-- 24px from the column on its left, though the title may come closer to that one -->
			<div class="ml-3 hidden shrink-0 @min-[39rem]/list:block">
				<div class="figures flex flex-col items-end whitespace-nowrap tabular-nums">
					<p class="accuracy text-[22px] leading-6 font-bold text-black">{accuracy}</p>
					{#if pp}
						<p class="pp text-[17px] leading-5 font-bold text-[#3A3A3A]">{pp}</p>
					{/if}
				</div>
			</div>
		</div>
	</div>

	<!-- Narrow row: a band across its whole width, always one line, like the strip of a top play -->
	<div
		class="band col-span-2 flex min-w-0 items-center justify-between gap-2 bg-[#D2D2D2] px-2 whitespace-nowrap text-black transition-colors group-hover:bg-[#c6c6c6] @min-[39rem]/list:hidden"
	>
		<span class="flex min-w-0 flex-1">
			<span
				class="flex w-0 grow"
				style="min-width: {modRowMinWidth(play.Mods)}px; max-width: {modRowWidth(
					play.Mods,
					false,
					BAND_ICON
				)}px"
			>
				<ModRow mods={play.Mods} size={BAND_ICON} class="w-full !justify-start" />
			</span>
		</span>
		<p class="figures flex shrink-0 items-baseline gap-3 leading-5 tabular-nums">
			<span class="accuracy text-[13px] font-semibold">{accuracy}</span>
			{#if pp}
				<span class="pp text-[17px] font-bold">{pp}</span>
			{/if}
		</p>
	</div>
</div>

<style>
	/* A narrow row. A title of one line at full size, any longer one a little smaller */
	.title {
		--long: calc(100cqi - var(--date) - 8px - var(--t1) * 15px);
		font-size: clamp(13.5px, var(--long) * 1000 + 13.5px, 15px);
		line-height: clamp(16px, var(--long) * 1000 + 16px, 18px);
	}

	/* Shrunk a little where that keeps a name on one line */
	.artist,
	.difficulty {
		--one: calc(100cqi / var(--a1));
		font-size: min(12px, var(--one) + max(0px, (11px - var(--one)) * 1000));
		line-height: 15px;
	}

	.difficulty {
		--one: calc(100cqi / var(--d1));
	}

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
