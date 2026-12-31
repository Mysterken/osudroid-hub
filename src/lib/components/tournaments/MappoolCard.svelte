<script lang="ts">
	import ExternalLink from '#lib/components/ui/ExternalLink.svelte';
	import type { TournamentMappoolMap } from '#lib/models/tournament.ts';
	import { m } from '#lib/paraglide/messages.js';
	import { localHref } from '#lib/utils/localHref.ts';
	import { parseMapTitle } from '#lib/utils/mapTitle.ts';
	import { getModColor } from '#lib/utils/modColors.ts';
	import { ExternalLinkIcon } from '@lucide/svelte';

	let { map, highlighted = false }: { map: TournamentMappoolMap; highlighted?: boolean } = $props();

	const name = $derived(parseMapTitle(map.title));
	const cover = $derived(
		map.coverUrl ??
			(map.beatmapsetId && `https://assets.ppy.sh/beatmaps/${map.beatmapsetId}/covers/cover.jpg`)
	);
	let failedCover = $state<string>();

	const length = $derived(map.length?.replace(/^0(?=\d:)/, ''));
	const bpm = $derived(map.bpm ? `${map.bpm} BPM` : undefined);
	const settings = $derived(
		[
			map.cs !== undefined && `CS ${map.cs}`,
			map.ar !== undefined && `AR ${map.ar}`,
			map.od !== undefined && `OD ${map.od}`
		]
			.filter(Boolean)
			.join(' / ')
	);
</script>

<article
	data-highlight={highlighted ? 'true' : undefined}
	class="flex h-full min-w-0 flex-col overflow-hidden rounded-xl border bg-[#E5E5E5] {highlighted
		? 'border-pink-400 ring-2 ring-pink-400'
		: 'border-[#3C3C3C]'}"
>
	<div
		class="relative flex min-h-17 grow items-center gap-3 bg-[#17171F] py-2 pr-2.5 pl-14.5 tablet-sm:min-h-23.5 tablet-sm:flex-col tablet-sm:items-stretch tablet-sm:gap-0"
	>
		{#if cover && cover !== failedCover}
			<img
				src={cover}
				alt=""
				loading="lazy"
				decoding="async"
				onerror={() => (failedCover = cover)}
				class="absolute inset-0 size-full object-cover"
			/>
		{/if}
		<div class="absolute inset-0 bg-linear-to-r from-black/75 to-black/55"></div>
		<span
			class="absolute top-0 left-0 rounded-br-lg px-2 py-0.5 text-xs font-bold {getModColor(
				map.slot
			).tag}"
		>
			{map.slot}
		</span>
		<div class="relative min-w-0 grow self-start text-[13px] leading-snug wrap-anywhere">
			<h4 class="text-[15px] leading-tight font-bold text-white">
				{#if map.beatmapsetId && map.beatmapId}
					<a
						href={localHref(`/leaderboard/beatmapsets/${map.beatmapsetId}/${map.beatmapId}`)}
						class="hover:text-pink-300 hover:underline"
					>
						{name.title}
					</a>
				{:else}
					{name.title}
				{/if}
			</h4>
			{#if name.artist}<p class="text-gray-200">{name.artist}</p>{/if}
			{#if name.difficulty}<p class="text-yellow-300">[{name.difficulty}]</p>{/if}
		</div>
		{#if settings || bpm || length}
			<p
				class="relative shrink-0 text-right text-[11px] leading-snug text-gray-200 tablet-sm:text-xs"
			>
				{#if bpm || length}
					<span class="block text-xs text-white tablet-sm:hidden">
						{[bpm, length].filter(Boolean).join(' / ')}
					</span>
				{/if}
				{settings}
			</p>
		{/if}
	</div>
	<div
		class="flex min-h-8 items-center gap-x-2.5 px-2.5 py-1 text-[13px] text-black tablet-sm:flex-wrap"
	>
		{#if map.description || map.mapper || map.nominator}
			<!-- Beside the numbers on a phone, on a line of its own under them from a tablet up -->
			<p
				class="flex min-w-0 grow flex-wrap items-center gap-x-2 gap-y-0.5 text-xs leading-tight tablet-sm:order-last tablet-sm:basis-full"
			>
				{#if map.description}
					<span class="rounded border border-black/40 px-1.5 text-xs font-semibold">
						{map.description}
					</span>
				{/if}
				{#if map.mapper}
					<span class="min-w-0 wrap-anywhere">{m.beatmap_by({ creator: map.mapper })}</span>
				{/if}
				{#if map.nominator}
					<span class="min-w-0 wrap-anywhere text-gray-700">
						{m.mappools_picked_by({ name: map.nominator })}
					</span>
				{/if}
			</p>
		{/if}
		{#if map.droidSr}
			<b class="shrink-0 text-[15px] max-tablet-sm:order-1 tablet-sm:text-[13px]">
				<span class="sr-only">osu!droid</span>
				{map.droidSr.toFixed(2)}★
			</b>
		{/if}
		{#if length}<span class="max-tablet-sm:hidden">{length}</span>{/if}
		{#if bpm}<span class="max-tablet-sm:hidden">{bpm}</span>{/if}
		{#if map.sr}
			<span class="shrink-0 text-xs max-tablet-sm:ml-auto tablet-sm:text-[13px]">
				{map.sr.toFixed(2)}{map.droidSr ? '' : '★'} PC
			</span>
		{/if}
		{#if map.url}
			<ExternalLink
				href={map.url}
				class="-mr-1 grid size-6 shrink-0 place-items-center rounded hover:bg-black/10 max-tablet-sm:order-2 tablet-sm:ml-auto"
				ariaLabel={m.mappools_open_on_osu()}
			>
				<ExternalLinkIcon size={14} />
			</ExternalLink>
		{/if}
	</div>
</article>
