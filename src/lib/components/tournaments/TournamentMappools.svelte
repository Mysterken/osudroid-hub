<script lang="ts">
	import MappoolCard from '#lib/components/tournaments/MappoolCard.svelte';
	import TabSearch from '#lib/components/tournaments/TabSearch.svelte';
	import ExternalLink from '#lib/components/ui/ExternalLink.svelte';
	import type { TournamentMappoolMap, TournamentMappoolRound } from '#lib/models/tournament.ts';
	import { m } from '#lib/paraglide/messages.js';
	import { modOfSlot } from '#lib/utils/qualifierBoard.ts';
	import { roundSlug } from '#lib/utils/tournamentUrl.ts';
	import { DownloadIcon } from '@lucide/svelte';

	/** Slug of all rounds together. */
	const ALL = 'all';

	let {
		mappools = [],
		round = null,
		roundHref,
		highlightedTarget = null
	}: {
		mappools: TournamentMappoolRound[];
		/** Slug of the selected round, or null for the first one. */
		round?: string | null;
		roundHref: (round: string) => string;
		highlightedTarget?: string | null;
	} = $props();

	let search = $state('');
	const query = $derived(search.trim().toLowerCase());

	function isFound({ title, slot, mapper, description }: TournamentMappoolMap, q: string): boolean {
		return [title, slot, mapper, description, `${title} (${mapper})`].some((text) =>
			text?.toLowerCase().includes(q)
		);
	}
	const isHighlighted = (map: TournamentMappoolMap) =>
		highlightedTarget !== null && isFound(map, highlightedTarget);

	const chosen = $derived.by(() => {
		if (round === ALL) return undefined;
		return (
			mappools.find((pool) => roundSlug(pool.round) === round) ??
			// A link to a map opens the round it is in
			mappools.find((pool) => pool.maps.some(isHighlighted)) ??
			mappools[0]
		);
	});

	/** A search goes through every round, whichever one is open. */
	const shown = $derived.by(() => {
		if (!query) return chosen ? [chosen] : mappools;
		return mappools
			.map((pool) => ({ ...pool, maps: pool.maps.filter((map) => isFound(map, query)) }))
			.filter((pool) => pool.maps.length > 0);
	});
	const isSingle = $derived(!query && chosen !== undefined);

	function byMod(maps: TournamentMappoolMap[]): [string, TournamentMappoolMap[]][] {
		return [...Map.groupBy(maps, (map) => modOfSlot(map.slot))];
	}

	// Some archived events kept their packs only: nothing to search then
	const hasMaps = $derived(mappools.some((pool) => pool.maps.length > 0));
</script>

{#snippet roundLink(slug: string, label: string, active: boolean)}
	<a
		href={roundHref(slug)}
		aria-current={active ? 'true' : undefined}
		data-sveltekit-reset="false"
		{@attach (link) => {
			const row = link.parentElement;
			if (active && row) row.scrollLeft = link.offsetLeft - row.offsetLeft - 12;
		}}
		class="flex min-h-9 shrink-0 items-center rounded-[10px] border px-3 text-[13px] font-semibold whitespace-nowrap tablet-sm:px-3.5 tablet-sm:text-sm {active
			? 'border-transparent bg-[#E5E5E5] text-black'
			: 'border-[#3C3C3C] bg-[#2A2A2A] text-gray-200 hover:border-[#5A5A5A]'}"
	>
		{label}
	</a>
{/snippet}

{#snippet countAndPack(pool: TournamentMappoolRound)}
	{#if pool.maps.length}
		<span class="text-[13px] whitespace-nowrap text-gray-300 tablet-sm:text-sm">
			{m.maps_count({ count: pool.maps.length })}
		</span>
	{/if}
	{#if pool.packUrl}
		<ExternalLink
			href={pool.packUrl}
			class="ml-auto flex min-h-9 items-center gap-2 rounded-[10px] border border-[#3C3C3C] bg-[#2A2A2A] px-3 text-[13px] font-semibold whitespace-nowrap text-white hover:border-[#5A5A5A] tablet-sm:ml-0 tablet-sm:text-sm"
		>
			<DownloadIcon size={16} aria-hidden="true" />
			{m.mappools_download()}
		</ExternalLink>
	{/if}
{/snippet}

{#if hasMaps}
	<TabSearch
		bind:value={search}
		label={m.mappools_filter_label()}
		placeholder={m.mappools_filter_placeholder()}
		class="tablet-sm:w-85 desktop-sm:w-auto"
	/>
{/if}

{#if !query && (mappools.length > 1 || isSingle)}
	<div class="flex flex-wrap items-start justify-between gap-x-4 gap-y-2.5">
		{#if mappools.length > 1}
			<div
				class="no-scrollbar -mx-3 flex min-w-0 gap-2 overflow-x-auto px-3 max-tablet-sm:w-[calc(100%+1.5rem)] tablet-sm:mx-0 tablet-sm:flex-1 tablet-sm:flex-wrap tablet-sm:px-0"
			>
				{#each mappools as pool (pool.round)}
					{@render roundLink(roundSlug(pool.round), pool.round, chosen === pool)}
				{/each}
				{@render roundLink(ALL, m.all_rounds(), !chosen)}
			</div>
		{/if}
		{#if isSingle && chosen}
			<h2 class="sr-only">{chosen.round}</h2>
			{#if chosen.maps.length || chosen.packUrl}
				<div class="flex min-h-9 items-center gap-4 max-tablet-sm:w-full">
					{@render countAndPack(chosen)}
				</div>
			{/if}
		{/if}
	</div>
{/if}

{#if shown.length === 0}
	<p
		class="rounded-xl border border-[#3C3C3C] bg-[#2A2A2A] px-4 py-10 text-center text-sm text-gray-300"
	>
		{m.mappools_empty({ query: search.trim() })}
	</p>
{/if}

{#each shown as pool (pool.round)}
	<section class="flex flex-col gap-2.5 tablet-sm:gap-4">
		{#if !isSingle}
			<header class="flex flex-wrap items-center gap-x-4 gap-y-2 not-first:mt-3">
				<h2 class="font-semibold text-white tablet-sm:text-lg">{pool.round}</h2>
				{@render countAndPack(pool)}
			</header>
		{/if}
		{#each byMod(pool.maps) as [mod, maps] (mod)}
			<div class="flex flex-col gap-2">
				<h3 class="text-sm font-semibold text-gray-300 max-tablet-sm:sr-only">{mod}</h3>
				<ul class="grid gap-2.5 tablet-sm:grid-cols-2 tablet-sm:gap-3 desktop-sm:grid-cols-3">
					{#each maps as map, i (i)}
						<li class="min-w-0"><MappoolCard {map} highlighted={isHighlighted(map)} /></li>
					{/each}
				</ul>
			</div>
		{/each}
	</section>
{/each}
