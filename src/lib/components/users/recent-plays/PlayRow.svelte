<script lang="ts">
	import { fromAction } from 'svelte/attachments';
	import { m } from '#lib/paraglide/messages.js';
	import { formatDate, formatDateTime, formatNumber, formatPercent } from '#lib/utils/format.ts';
	import { getLocale } from '#lib/paraglide/runtime.js';
	import { tooltip } from '#lib/actions/tooltip.ts';
	import { playUtils } from '#lib/utils/playUtils.ts';
	import { fitStyle, textEms } from '#lib/utils/textFit.ts';
	import { modRowMinWidth } from '#lib/utils/modRow.ts';
	import LetterRank from '#lib/components/ui/LetterRank.svelte';
	import ModRow from '#lib/components/users/ModRow.svelte';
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
	let when = $derived(
		variant === 'recent'
			? shortDateTime
			: play.PlayedDate
				? formatDate(play.PlayedDate)
				: m.unknown_date()
	);
	let scoreLine = $derived(
		`${formatNumber(play.MapScore)} / ${formatNumber(play.MapCombo)}x / ${m.miss_count({ count: play.MapMiss })}`
	);
	// A phone's third line: what stands beside the score line or the accuracy
	let lineRest = $derived(Math.ceil(16 + textEms(when) * 11 + modRowMinWidth(play.Mods)));
	let fullDate = $derived(play.PlayedDate ? formatDateTime(play.PlayedDate) : '');
	let pp = $derived(play.MapPP && play.MapPP > 0 ? `${Math.round(play.MapPP)}pp` : m.unranked());
</script>

<div
	class="{variant === 'recent'
		? 'recent-play'
		: 'first-place'} flex cursor-pointer items-center gap-2 rounded-lg border border-[#3C3C3C] bg-[#2A2A2A] px-2 py-[5px] text-left transition-colors hover:border-pink-400/60 tablet-sm:gap-3 tablet-sm:px-3.5 tablet-sm:py-[7px]"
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
		sx="w-5 shrink-0 tablet-sm:w-6 text-center text-xl font-extrabold"
	/>

	<div class="min-w-0 flex-1">
		<div class="flex items-start gap-2 tablet-sm:gap-4">
			<div class="min-w-0 flex-1 [container-type:inline-size]">
				<h3
					class="text-[length:clamp(13px,100cqi/var(--ems),15px)] leading-[19px] font-bold wrap-anywhere text-white desktop-sm:text-[length:clamp(14px,100cqi/var(--ems),15px)]"
					style={fitStyle([songTitle, true])}
				>
					{songTitle}
				</h3>
			</div>
			<div class="flex shrink-0 items-center gap-2 leading-[19px] whitespace-nowrap">
				<ModRow mods={play.Mods} class="hidden tablet-sm:flex" />
				{#if variant === 'recent'}
					<p class="text-sm font-extrabold text-white">{accuracy}</p>
				{:else}
					<p class="hidden text-sm text-gray-200 tablet-sm:block">{accuracy}</p>
					<p class="min-w-14 text-right text-sm font-extrabold text-pink-400">{pp}</p>
				{/if}
			</div>
		</div>

		<div class="flex items-start gap-4">
			<div class="min-w-0 flex-1 [container-type:inline-size]">
				<p
					class="text-[length:clamp(11px,100cqi/var(--ems),12px)] leading-4 wrap-anywhere text-gray-300"
					style={fitStyle([`${songArtist} `], [`[${difficulty}]`, true])}
				>
					{songArtist}
					<span class="font-semibold text-yellow-300">[{difficulty}]</span>
				</p>
			</div>
			<p
				class="hidden shrink-0 text-[11px] leading-4 whitespace-nowrap text-gray-400 tablet-sm:block"
			>
				{#if variant === 'recent'}{scoreLine} ·{/if}
				<span {@attach fromAction(tooltip, () => ({ text: fullDate }))}>{when}</span>
			</p>
		</div>

		<!-- Phone -->
		<div
			class="mt-0.5 flex h-[18px] items-center gap-2 text-[11px] whitespace-nowrap text-gray-400 [container-type:inline-size] tablet-sm:hidden"
		>
			<ModRow mods={play.Mods} />
			{#if variant === 'recent'}
				<p
					class="shrink-0 text-[length:clamp(8px,(100cqi-var(--rest))/var(--ems),11px)] tabular-nums"
					style="{fitStyle([scoreLine])}; --rest: {lineRest}px"
				>
					{scoreLine}
				</p>
			{:else}
				<p class="shrink-0 text-gray-200">{accuracy}</p>
			{/if}
			<p class="ml-auto shrink-0" {@attach fromAction(tooltip, () => ({ text: fullDate }))}>
				{when}
			</p>
		</div>
	</div>
</div>
