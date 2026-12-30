<script lang="ts">
	import { fromAction } from 'svelte/attachments';
	import { m } from '#lib/paraglide/messages.js';
	import { formatDate, formatDateTime, formatNumber, formatPercent } from '#lib/utils/format.ts';
	import { getLocale } from '#lib/paraglide/runtime.js';
	import { tooltip } from '#lib/actions/tooltip.ts';
	import { playUtils } from '#lib/utils/playUtils.ts';
	import { fitStyle, textEms, wrapEms } from '#lib/utils/textFit.ts';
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
	let scoreParts = $derived([
		formatNumber(play.MapScore),
		`${formatNumber(play.MapCombo)}x`,
		m.miss_count({ count: play.MapMiss })
	]);
	let scoreLine = $derived(scoreParts.join(' / '));
	let fullDate = $derived(play.PlayedDate ? formatDateTime(play.PlayedDate) : '');
	// Only the play's own figure: nothing is estimated, and no dash stands in for a missing one
	let pp = $derived(showPp && play.MapPP && play.MapPP > 0 ? `${Math.round(play.MapPP)}pp` : null);
	// What a phone's band leaves the score line: it gets smaller before the icons do
	let bandRest = $derived(8 + modRowWidth(play.Mods, false, BAND_ICON));

	// How narrow the box may be for a name to take one line: the font sizes follow from these in
	// the style below
	// The date stands at the end of the title's line
	let widths = $derived(
		[
			`--date: ${Math.ceil(textEms(day) * 11)}px`,
			`--t1: ${wrapEms(1, [songTitle, true])}`,
			`--a1: ${wrapEms(1, [songArtist])}`,
			`--d1: ${wrapEms(1, [`[${difficulty}]`, true])}`
		].join('; ')
	);
</script>

{#snippet figures()}
	<div class="figures flex flex-col items-end whitespace-nowrap tabular-nums">
		<p
			class="accuracy text-[17px] leading-[18px] font-bold text-black @min-[39rem]/list:text-[22px] @min-[39rem]/list:leading-6"
		>
			{accuracy}
		</p>
		{#if pp}
			<p
				class="pp text-[14px] leading-[15px] font-bold text-[#3A3A3A] @min-[39rem]/list:text-[17px] @min-[39rem]/list:leading-5"
			>
				{pp}
			</p>
		{/if}
	</div>
{/snippet}

<div
	class="{variant === 'recent'
		? 'recent-play'
		: 'first-place'} group grid min-h-[92px] cursor-pointer grid-cols-[60px_minmax(0,1fr)] grid-rows-[minmax(70px,1fr)_22px] overflow-hidden rounded-lg bg-[#E5E5E5] text-left transition-colors hover:bg-[#d8d8d8] @min-[39rem]/list:min-h-[88px] @min-[39rem]/list:grid-cols-[150px_minmax(0,1fr)] @min-[39rem]/list:grid-rows-1 @min-[39rem]/list:hover:bg-[#c9c9c9]"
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

	<!-- The same space above and below, so that what is centred here is centred in the row -->
	<div class="flex min-w-0 [container-type:inline-size]">
		<div
			class="flex min-w-0 flex-1 px-2 pt-[3px] phone-lg:px-3 @min-[39rem]/list:items-center @min-[39rem]/list:gap-3 @min-[39rem]/list:py-1 @min-[39rem]/list:pr-4 @min-[39rem]/list:pl-4 @min-[46rem]/list:pr-8"
			style={widths}
		>
			<div
				class="flex min-w-0 flex-1 flex-col [container-type:inline-size] @min-[39rem]/list:justify-center"
			>
				<div class="title-line relative flex items-baseline gap-2">
					<h3 class="title min-w-0 flex-1 font-bold wrap-anywhere text-black">{songTitle}</h3>
					<p
						class="date relative shrink-0 text-[11px] whitespace-nowrap text-[#505050] @min-[39rem]/list:hidden"
						{@attach fromAction(tooltip, () => ({ text: fullDate }))}
					>
						<span aria-hidden="true">{day}</span>
						<span class="sr-only">{fullDate || day}</span>
					</p>
				</div>
				<!-- On a narrow row the figures are centred in what the title leaves -->
				<div
					class="flex flex-1 items-center gap-2 @min-[39rem]/list:block @min-[39rem]/list:flex-none"
				>
					<div class="min-w-0 flex-1 [container-type:inline-size]">
						<p class="artist wrap-anywhere text-[#3A3A3A]">{songArtist}</p>
						<p class="difficulty font-semibold wrap-anywhere text-[#505050]">[{difficulty}]</p>
					</div>
					<!--
						Centred, by two equal spaces. Where a longer title leaves too little room, the pair moves
						up into the space above its digits and ends 4px above the foot, so that the tails of
						"pp" stay clear of the band. The 8px taken off the figures and given back to the space
						below cancel out: a row's height is that of the figures alone.
					-->
					<div class="flex shrink-0 flex-col self-stretch @min-[39rem]/list:hidden">
						<span class="flex-[1_1_0]"></span>
						<div class="relative top-1 -mt-2">
							{@render figures()}
						</div>
						<span class="min-h-2 flex-[1_1_0]"></span>
					</div>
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
				<p class="score text-[13px] leading-[18px] text-[#505050] tabular-nums">{scoreLine}</p>
				<p
					class="text-[13px] leading-[18px] text-[#505050]"
					{@attach fromAction(tooltip, () => ({ text: fullDate }))}
				>
					{when}
				</p>
			</div>
			<!-- 24px from the column on its left, though the title may come closer to that one -->
			<div class="ml-3 hidden shrink-0 @min-[39rem]/list:block">
				{@render figures()}
			</div>
		</div>
	</div>

	<!-- Narrow row: a band across its whole width, always one line -->
	<div
		class="band col-span-2 bg-[#D2D2D2] px-2 transition-colors [container-type:inline-size] group-hover:bg-[#c6c6c6] @min-[39rem]/list:hidden"
	>
		<div class="flex h-full items-center gap-2 whitespace-nowrap">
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
			<p
				class="score shrink-0 text-[length:clamp(10px,(100cqi-var(--rest))/var(--ems),11px)] leading-[14px] text-[#505050] tabular-nums"
				style="{fitStyle([scoreLine])}; --rest: {bandRest}px"
			>
				{scoreLine}
			</p>
		</div>
	</div>
</div>

<style>
	/* A narrow row. A title of one line at full size, any longer one a little smaller */
	.title {
		--long: calc(100cqi - var(--date) - 8px - var(--t1) * 15px);
		font-size: clamp(13.5px, var(--long) * 1000 + 13.5px, 15px);
		line-height: clamp(16px, var(--long) * 1000 + 16px, 18px);
	}

	/*
	 * A title a third longer than its line, so one whose second line reaches over the figures, stands
	 * 1px higher, its date with it, clear of their digits. A title on one line is never moved.
	 */
	.title-line {
		top: clamp(-1px, (100cqi - var(--date) - 8px - var(--t1) * 10px) * 1000, 0px);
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
		.title-line {
			top: 0;
		}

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
