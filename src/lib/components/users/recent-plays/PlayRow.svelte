<script lang="ts">
	import { fromAction } from 'svelte/attachments';
	import { m } from '#lib/paraglide/messages.js';
	import { formatDate, formatDateTime, formatNumber, formatPercent } from '#lib/utils/format.ts';
	import { getLocale } from '#lib/paraglide/runtime.js';
	import { tooltip } from '#lib/actions/tooltip.ts';
	import { playUtils } from '#lib/utils/playUtils.ts';
	import LetterRank from '#lib/components/ui/LetterRank.svelte';
	import ModIcon from '#lib/components/ui/ModIcon.svelte';
	import type { Play } from '#lib/models/play.ts';

	let {
		play,
		variant = 'recent',
		onopen
	}: {
		play: Play;
		/** `recent` shows the score and when; `firsts` shows the pp and the day. */
		variant?: 'recent' | 'firsts';
		onopen: () => void;
	} = $props();

	let { songArtist, songTitle, difficulty } = $derived(
		playUtils.convertTitleToBeatmapMetadata(play.Filename.replaceAll('_', ' '))
	);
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
	let scoreLine = $derived(
		`${formatNumber(play.MapScore)} / ${formatNumber(play.MapCombo)}x / ${m.miss_count({ count: play.MapMiss })}`
	);
	let fullDate = $derived(play.PlayedDate ? formatDateTime(play.PlayedDate) : '');
	let pp = $derived(play.MapPP && play.MapPP > 0 ? `${Math.round(play.MapPP)}pp` : m.unranked());
</script>

{#snippet modIcons()}
	<span class="mods flex items-center gap-0.5 [&:not(:has(*))]:hidden">
		{#each play.Mods as mod, i (i)}
			<ModIcon size={play.Mods.length > 3 ? 24 : 30} length={play.Mods.length} {mod} />
		{/each}
	</span>
{/snippet}

<div
	class="{variant === 'recent'
		? 'recent-play'
		: 'first-place'} grid cursor-pointer grid-cols-[2.75rem_minmax(0,1fr)_auto] items-start gap-x-3 rounded-lg border border-[#3C3C3C] bg-[#2A2A2A] p-3 text-left transition-colors hover:border-pink-400/60 tablet-sm:items-center desktop-sm:flex desktop-sm:gap-4"
	role="button"
	tabindex="0"
	onclick={onopen}
	onkeydown={(e) => {
		if (e.key !== 'Enter' && e.key !== ' ') return;
		e.preventDefault();
		onopen();
	}}
>
	<LetterRank
		bright
		rank={play.MapRank || 'S'}
		sx="flex size-11 shrink-0 items-center justify-center self-start rounded-md border border-[#3C3C3C] bg-[#1E1E1E] text-lg font-extrabold tablet-sm:self-center"
	/>

	<div class="min-w-0 desktop-sm:flex-1">
		<h3 class="line-clamp-2 text-base leading-5 font-bold break-words text-white">{songTitle}</h3>
		<div class="tablet-sm:flex tablet-sm:items-baseline tablet-sm:gap-2">
			<!-- The difficulty gives way first: the artist keeps its width up to most of the line -->
			<p class="truncate text-xs text-gray-300 tablet-sm:max-w-[70%] tablet-sm:shrink-0">
				{songArtist}
			</p>
			<p class="truncate text-xs font-semibold text-yellow-300 tablet-sm:min-w-0">[{difficulty}]</p>
		</div>
		{#if variant === 'recent'}
			<p class="hidden truncate text-xs text-gray-300 tablet-sm:block desktop-sm:hidden">
				{scoreLine}
			</p>
		{:else}
			<div class="mt-1 tablet-sm:hidden">{@render modIcons()}</div>
		{/if}
	</div>

	{#if variant === 'recent'}
		<p class="hidden shrink-0 text-xs text-gray-300 desktop-sm:block">{scoreLine}</p>
	{/if}

	<div class="flex items-center gap-4 self-stretch desktop-sm:self-auto">
		<div class="hidden tablet-sm:flex tablet-sm:min-w-9 tablet-sm:justify-end">
			{@render modIcons()}
		</div>
		{#if variant === 'firsts'}
			<p
				class="hidden w-28 text-right text-xs text-gray-400 tablet-sm:block"
				{@attach fromAction(tooltip, () => ({ text: fullDate }))}
			>
				{play.PlayedDate ? formatDate(play.PlayedDate) : m.unknown_date()}
			</p>
		{/if}
		<div class="flex min-w-20 flex-col items-end self-stretch tablet-sm:self-center">
			{#if variant === 'recent'}
				<p class="text-base font-extrabold text-white">{accuracy}</p>
				<p class="text-xs text-gray-400" {@attach fromAction(tooltip, () => ({ text: fullDate }))}>
					{shortDateTime}
				</p>
			{:else}
				<p class="text-base font-extrabold text-pink-400">{pp}</p>
				<p class="text-xs text-gray-200">{accuracy}</p>
				<p
					class="mt-auto pt-2 text-xs text-gray-400 tablet-sm:hidden"
					{@attach fromAction(tooltip, () => ({ text: fullDate }))}
				>
					{play.PlayedDate ? formatDate(play.PlayedDate) : m.unknown_date()}
				</p>
			{/if}
		</div>
	</div>

	{#if variant === 'recent'}
		<!-- Phone: the score line runs under the accuracy column so that it is never cut off. -->
		<div class="col-span-2 col-start-2 mt-1 flex items-center gap-2 text-xs tablet-sm:hidden">
			{#if play.Mods.length > 0}{@render modIcons()}{/if}
			<p class="truncate text-gray-300">{scoreLine}</p>
		</div>
	{/if}
</div>
