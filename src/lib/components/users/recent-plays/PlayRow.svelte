<script lang="ts">
	import { fromAction } from 'svelte/attachments';
	import { m } from '#lib/paraglide/messages.js';
	import { formatDate, formatDateTime, formatNumber, formatPercent } from '#lib/utils/format.ts';
	import { getLocale } from '#lib/paraglide/runtime.js';
	import { tooltip } from '#lib/actions/tooltip.ts';
	import { playUtils } from '#lib/utils/playUtils.ts';
	import { fitStyle, textEms, wrapEms } from '#lib/utils/textFit.ts';
	import { modRowFullWidth, modRowMinWidth } from '#lib/utils/modRow.ts';
	import LetterRank from '#lib/components/ui/LetterRank.svelte';
	import ModRow from '#lib/components/users/ModRow.svelte';
	import type { Play } from '#lib/models/play.ts';
	import type { BeatmapExtended } from '#lib/models/osuApi/beatmap.ts';

	let {
		play,
		beatmap,
		variant = 'recent',
		onopen
	}: {
		play: Play;
		beatmap?: BeatmapExtended | null;
		/** `recent` shows when; `firsts` shows the pp and the day. */
		variant?: 'recent' | 'firsts';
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
	// Without the spaces on a phone, where every pixel counts
	let compactScore = $derived(scoreParts.join('/'));
	// What stands beside the score line on a phone: gaps, mods and date
	let lineRest = $derived(Math.ceil(10 + textEms(when) * 10.5 + modRowFullWidth(play.Mods)));
	let fullDate = $derived(play.PlayedDate ? formatDateTime(play.PlayedDate) : '');
	let pp = $derived(play.MapPP && play.MapPP > 0 ? `${Math.round(play.MapPP)}pp` : m.unranked());

	let widths = $derived(
		[
			`--t1: ${wrapEms(1, [songTitle, true])}`,
			`--t2: ${wrapEms(2, [songTitle, true])}`,
			`--a1: ${wrapEms(1, [songArtist])}`,
			`--d1: ${wrapEms(1, [`[${difficulty}]`, true])}`
		].join('; ')
	);
</script>

<div
	class="{variant === 'recent'
		? 'recent-play'
		: 'first-place'} flex min-h-[92px] cursor-pointer overflow-hidden rounded-lg border border-[#555] bg-[#383838] text-left transition-colors hover:border-pink-400 @min-[39rem]/list:min-h-[88px]"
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
		<!-- Darker behind the grade, so that its colour reads even on white artwork -->
		<div
			class="absolute inset-0 bg-[radial-gradient(circle_closest-side,rgb(0_0_0/0.75)_60%,rgb(0_0_0/0.55))]"
		></div>
		<LetterRank
			bright
			rank={play.MapRank || 'S'}
			sx="relative flex h-full items-center justify-center text-2xl font-extrabold [text-shadow:0_1px_3px_#000] @min-[39rem]/list:text-3xl"
		/>
	</div>

	<div
		class="flex min-w-0 flex-1 flex-col justify-center px-2 py-0.5 @min-[39rem]/list:flex-row @min-[39rem]/list:items-center @min-[39rem]/list:justify-start @min-[39rem]/list:gap-4 @min-[39rem]/list:px-4 @min-[39rem]/list:py-1"
		style={widths}
	>
		<div class="min-w-0 @min-[39rem]/list:flex-1">
			<div class="flex items-start gap-2">
				<div class="min-w-0 flex-1 [container-type:inline-size]">
					<h3 class="title font-bold wrap-anywhere text-white">{songTitle}</h3>
				</div>
				<p class="shrink-0 text-sm leading-[18px] font-extrabold @min-[39rem]/list:hidden">
					{#if variant === 'recent'}
						<span class="text-white">{accuracy}</span>
					{:else}
						<span class="text-pink-300">{pp}</span>
					{/if}
				</p>
			</div>
			<div class="flex items-start gap-2">
				<div class="min-w-0 flex-1 [container-type:inline-size]">
					<p class="artist wrap-anywhere text-gray-200">{songArtist}</p>
				</div>
				{#if variant === 'firsts'}
					<p class="shrink-0 text-xs leading-[15px] text-gray-200 @min-[39rem]/list:hidden">
						{accuracy}
					</p>
				{/if}
			</div>
			<div class="[container-type:inline-size]">
				<p class="difficulty font-semibold wrap-anywhere text-yellow-300">[{difficulty}]</p>
			</div>
		</div>

		<!-- Wide row -->
		<div class="hidden shrink-0 flex-col items-end whitespace-nowrap @min-[39rem]/list:flex">
			<div class="flex items-center gap-2">
				<ModRow mods={play.Mods} wide />
				<p class="text-base font-extrabold text-white">{accuracy}</p>
				{#if variant === 'firsts'}
					<p class="min-w-14 text-right text-base font-extrabold text-pink-300">{pp}</p>
				{/if}
			</div>
			<p class="text-xs leading-[18px] text-gray-200 tabular-nums">{scoreLine}</p>
			<p
				class="text-xs leading-4 text-gray-300"
				{@attach fromAction(tooltip, () => ({ text: fullDate }))}
			>
				{when}
			</p>
		</div>

		<!-- Narrow row. A line too crowded for one lets the date drop below -->
		<div
			class="line flex min-h-5 flex-wrap items-center gap-x-1 whitespace-nowrap text-gray-300 [container-type:inline-size] @min-[39rem]/list:hidden"
		>
			<!-- The icons close up before anything drops to a second line -->
			{#if modRowMinWidth(play.Mods) > 0}
				<span
					class="flex max-w-max min-w-(--mods) grow basis-0"
					style="--mods: {modRowMinWidth(play.Mods)}px"
				>
					<ModRow mods={play.Mods} />
				</span>
			{/if}
			<p
				class="shrink-0 text-[length:clamp(10px,(100cqi-var(--rest))/var(--ems),11px)] text-gray-200 tabular-nums"
				style="{fitStyle([compactScore])}; --rest: {lineRest}px"
			>
				{compactScore}
			</p>
			<p
				class="ml-auto shrink-0 text-[10px] leading-3"
				{@attach fromAction(tooltip, () => ({ text: fullDate }))}
			>
				{when}
			</p>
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
		.title {
			font-size: 17px;
			line-height: 22px;
		}

		.artist,
		.difficulty {
			font-size: 13px;
			line-height: 18px;
		}
	}
</style>
