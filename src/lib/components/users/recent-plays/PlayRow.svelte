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

	let {
		play,
		beatmap,
		variant = 'recent',
		showPp = true,
		onopen
	}: {
		play: Play;
		beatmap?: BeatmapExtended | null;
		/** `recent` shows when; `firsts` shows the day. */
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
	let scoreParts = $derived([
		formatNumber(play.MapScore),
		`${formatNumber(play.MapCombo)}x`,
		m.miss_count({ count: play.MapMiss })
	]);
	let scoreLine = $derived(scoreParts.join(' / '));
	let fullDate = $derived(play.PlayedDate ? formatDateTime(play.PlayedDate) : '');
	// Only the play's own figure: nothing is estimated, and no dash stands in for a missing one
	let pp = $derived(showPp && play.MapPP && play.MapPP > 0 ? `${Math.round(play.MapPP)}pp` : null);
	let modsWidth = $derived(modRowWidth(play.Mods, false));
	// About what the column under the mods takes on a phone: mods wider than it reach over the title
	let sideWidth = $derived(
		Math.floor(
			Math.max(textEms(accuracy, true) * 17, textEms(pp ?? '', true) * 14, textEms(when) * 11)
		)
	);
	// The icons give way before a title needs a third line: `content` is the row without its art
	let titleWidth = $derived(Math.ceil(wrapEms(2, [songTitle, true]) * 15));
	const room = (content: string) =>
		`max(${modRowMinWidth(play.Mods)}px, min(${modsWidth}px, ${content} - ${32 + titleWidth}px))`;
	let modsRoom = $derived(room('100cqi'));
	// The same seen from the title, whose box is the row less the figures, the gap and the padding
	let reach = $derived(`max(0px, ${room(`100cqi + ${sideWidth + 24}px`)} - ${sideWidth - 6}px)`);

	let widths = $derived(
		[
			`--t1: ${wrapEms(1, [songTitle, true])}`,
			`--t2: ${wrapEms(2, [songTitle, true])}`,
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
		: 'first-place'} flex min-h-[92px] cursor-pointer overflow-hidden rounded-lg bg-[#E5E5E5] text-left transition-colors hover:bg-[#c9c9c9] @min-[39rem]/list:min-h-[88px]"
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
	<div class="art relative w-[60px] shrink-0 bg-[#222] @min-[39rem]/list:w-[150px]">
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
			sx="relative flex h-full items-center justify-center text-2xl font-extrabold [text-shadow:0_1px_3px_#000] @min-[39rem]/list:text-3xl"
		/>
	</div>

	<!-- The same space above and below, so that what is centred here is centred in the row -->
	<div class="flex min-w-0 flex-1 [container-type:inline-size]">
		<div
			class="flex min-w-0 flex-1 gap-2 px-2 py-1 phone-lg:px-3 @min-[39rem]/list:items-center @min-[39rem]/list:gap-3 @min-[39rem]/list:pr-4 @min-[39rem]/list:pl-4 @min-[46rem]/list:pr-8"
			style={widths}
		>
			<div class="flex min-w-0 flex-1 flex-col justify-center">
				<div class="title-room [container-type:inline-size]" style="--reach: {reach}">
					<h3 class="title font-bold wrap-anywhere text-black">{songTitle}</h3>
				</div>
				<div class="[container-type:inline-size]">
					<p class="artist wrap-anywhere text-[#3A3A3A]">{songArtist}</p>
				</div>
				<div class="[container-type:inline-size]">
					<p class="difficulty font-semibold wrap-anywhere text-[#505050]">[{difficulty}]</p>
				</div>
				<div class="[container-type:inline-size] @min-[39rem]/list:hidden">
					<p
						class="score text-[length:clamp(10px,100cqi/var(--ems),11px)] leading-[14px] whitespace-nowrap text-[#505050] tabular-nums"
						style={fitStyle([scoreLine])}
					>
						{scoreLine}
					</p>
				</div>
			</div>

			<!-- Narrow row: equal space above and below the figures keeps them in the middle -->
			<div
				class="grid shrink-0 grid-rows-[minmax(0,1fr)_auto_minmax(0,1fr)] justify-items-end @min-[39rem]/list:hidden"
			>
				<div class="relative w-0 self-start justify-self-end">
					<span class="absolute top-0 right-0 flex justify-end" style="width: {modsRoom}">
						<ModRow mods={play.Mods} class="w-full" />
					</span>
				</div>
				<div class="row-start-2">
					{@render figures()}
				</div>
				<p
					class="row-start-3 self-end text-[11px] leading-[14px] whitespace-nowrap text-[#505050]"
					{@attach fromAction(tooltip, () => ({ text: fullDate }))}
				>
					{when}
				</p>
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
</div>

<style>
	/*
	 * A narrow row. Two lines of title fit in its height, so names wrap at their normal size and only
	 * get smaller when that keeps the row from growing.
	 */
	.title {
		--fit: calc(100cqi / var(--t2));
		font-size: min(15px, var(--fit) + max(0px, (13px - var(--fit)) * 1000));
		line-height: 18px;
	}

	/* Mods wider than the column under them reach over the title's line */
	.title-room .title {
		max-width: calc(100% - var(--reach));
		--fit: calc((100cqi - var(--reach)) / var(--t2));
	}

	.artist,
	.difficulty {
		--one: calc(100cqi / var(--a1));
		font-size: min(
			12px,
			var(--one) + max(0px, (11px - var(--one)) * 1000) +
				max(0px, (var(--t1) * -15px + 100cqi) * 1000)
		);
		line-height: 15px;
	}

	.difficulty {
		--one: calc(100cqi / var(--d1));
	}

	@container list (min-width: 39rem) {
		.title-room .title {
			max-width: none;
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
