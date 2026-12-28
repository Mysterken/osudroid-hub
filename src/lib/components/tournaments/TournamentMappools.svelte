<script lang="ts">
	import { m } from '#lib/paraglide/messages.js';
	import type { TournamentMappoolMap, TournamentMappoolRound } from '#lib/models/tournament.ts';
	import ExternalLink from '#lib/components/ui/ExternalLink.svelte';
	import { localHref } from '#lib/utils/localHref.ts';
	import { formatRoundChip } from '#lib/utils/tournamentLabels.ts';
	import { roundSlug } from '#lib/utils/tournamentUrl.ts';
	import { SvelteSet } from 'svelte/reactivity';
	import {
		ChevronDownIcon,
		DownloadIcon,
		ExternalLinkIcon,
		SearchIcon,
		StarIcon
	} from '@lucide/svelte';

	let {
		mappools = [],
		round = null,
		roundHref,
		highlightedTarget = null
	}: {
		mappools: TournamentMappoolRound[];
		/** Slug of the selected round, or null for all rounds. */
		round?: string | null;
		roundHref: (round: string | null) => string;
		highlightedTarget?: string | null;
	} = $props();

	const selectedRound = $derived(
		mappools.find((r) => round && roundSlug(r.round) === round)?.round ?? 'ALL'
	);
	let hasInteracted = $state(false);
	let expandedRounds = new SvelteSet<string>();
	let mapSearch = $state('');

	function matchesMapQuery(map: TournamentMappoolMap, q: string): boolean {
		if (!q) return false;
		const label = [map.title, map.mapper ? `(${map.mapper})` : ''].filter(Boolean).join(' ');
		return (
			map.title.toLowerCase().includes(q) ||
			map.slot.toLowerCase().includes(q) ||
			(map.mapper?.toLowerCase().includes(q) ?? false) ||
			(map.description?.toLowerCase().includes(q) ?? false) ||
			label.toLowerCase().includes(q)
		);
	}

	let visibleRounds = $derived.by(() => {
		const base =
			selectedRound === 'ALL' ? mappools : mappools.filter((r) => r.round === selectedRound);
		const q = mapSearch.trim().toLowerCase();
		if (!q) return base;
		return base
			.map((r) => ({ ...r, maps: r.maps.filter((map) => matchesMapQuery(map, q)) }))
			.filter((r) => r.maps.length > 0);
	});

	function isRoundOpen(roundGroup: TournamentMappoolRound, idx: number): boolean {
		if (selectedRound !== 'ALL' || mapSearch.trim()) return true;
		if (
			highlightedTarget &&
			roundGroup.maps.some((map) => matchesMapQuery(map, highlightedTarget))
		) {
			return true;
		}
		if (!hasInteracted) return idx === 0;
		return expandedRounds.has(roundGroup.round);
	}

	function toggleRound(roundName: string) {
		if (selectedRound !== 'ALL') return;
		if (!hasInteracted) {
			hasInteracted = true;
			if (mappools[0]) expandedRounds.add(mappools[0].round);
		}
		if (expandedRounds.has(roundName)) {
			expandedRounds.delete(roundName);
		} else {
			expandedRounds.add(roundName);
		}
	}

	const allExpanded = $derived(
		mappools.length > 0 && mappools.every((r, idx) => isRoundOpen(r, idx))
	);

	// Some archived events kept their packs only: nothing to filter or expand then
	const hasMaps = $derived(mappools.some((r) => r.maps.length > 0));

	function toggleExpandAll() {
		hasInteracted = true;
		if (allExpanded) {
			expandedRounds.clear();
		} else {
			for (const r of mappools) expandedRounds.add(r.round);
		}
	}

	function slotColor(slot: string): string {
		const prefix = slot.slice(0, 2).toUpperCase();
		if (prefix === 'NM') return 'bg-sky-500/25 text-sky-200 border-sky-400/50';
		if (prefix === 'HD') return 'bg-amber-500/25 text-amber-200 border-amber-400/50';
		if (prefix === 'HR') return 'bg-rose-500/25 text-rose-200 border-rose-400/50';
		if (prefix === 'DT') return 'bg-purple-500/25 text-purple-200 border-purple-400/50';
		if (prefix === 'FM') return 'bg-emerald-500/25 text-emerald-200 border-emerald-400/50';
		if (prefix === 'PR') return 'bg-indigo-500/25 text-indigo-200 border-indigo-400/50';
		return 'bg-pink-500/25 text-pink-200 border-pink-400/50';
	}
</script>

{#snippet roundLink(slug: string | null, label: string, active: boolean)}
	<a
		href={roundHref(slug)}
		aria-current={active ? 'true' : undefined}
		data-sveltekit-reset="false"
		class="px-3 py-1.5 rounded-xl text-xs font-semibold transition-colors {active
			? 'bg-pink-600 text-white'
			: 'bg-[#2A2A2A] text-gray-300 hover:bg-[#353535] border border-[#3C3C3C]'}"
	>
		{label}
	</a>
{/snippet}

<div class="flex flex-col gap-5">
	{#if mappools.length > 0}
		<div class="flex flex-wrap items-center justify-between gap-2">
			{#if mappools.length > 1}
				<div class="flex flex-wrap gap-2">
					{@render roundLink(
						null,
						m.mappools_all_rounds({ count: mappools.length }),
						selectedRound === 'ALL'
					)}
					{#each mappools as r (r.round)}
						{@render roundLink(roundSlug(r.round), formatRoundChip(r), selectedRound === r.round)}
					{/each}
				</div>
			{:else}
				<div></div>
			{/if}

			{#if hasMaps}
				<div class="flex items-center gap-2 ml-auto">
					<div class="relative w-full tablet-sm:w-56">
						<SearchIcon
							size={14}
							class="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400 pointer-events-none"
						/>
						<input
							type="search"
							bind:value={mapSearch}
							placeholder={m.mappools_filter_placeholder()}
							aria-label={m.mappools_filter_label()}
							class="w-full pl-8 pr-3 py-1.5 rounded-xl bg-[#1C1C1C] border border-[#3B3B3B] text-xs text-white placeholder-gray-400"
						/>
					</div>
					{#if selectedRound === 'ALL' && mappools.length > 1 && !mapSearch.trim()}
						<button
							type="button"
							onclick={toggleExpandAll}
							class="px-3 py-1.5 rounded-xl text-xs font-semibold bg-[#2A2A2A] hover:bg-[#353535] text-gray-300 hover:text-white border border-[#3C3C3C] transition-colors cursor-pointer shrink-0"
						>
							{allExpanded ? m.mappools_collapse() : m.mappools_expand()}
						</button>
					{/if}
				</div>
			{/if}
		</div>
	{/if}

	{#if visibleRounds.length === 0}
		<div
			class="bg-[#232329] border border-[#383842] rounded-2xl p-6 text-center text-sm text-gray-400"
		>
			{m.mappools_empty({ query: mapSearch.trim() })}
		</div>
	{/if}

	{#each visibleRounds as roundGroup, rIdx (roundGroup.round)}
		{@const isOpen = isRoundOpen(roundGroup, rIdx)}
		<section class="bg-[#2A2A2A] border border-[#3C3C3C] rounded-2xl overflow-hidden">
			<header class="px-5 py-3.5 bg-[#1F1F24] flex flex-wrap items-center justify-between gap-3">
				{#if roundGroup.maps.length > 0}
					<button
						type="button"
						onclick={() => toggleRound(roundGroup.round)}
						aria-expanded={isOpen}
						class="flex-auto min-w-0 flex items-center justify-between gap-2.5 text-left {selectedRound ===
						'ALL'
							? 'cursor-pointer group'
							: ''}"
					>
						<div class="flex items-center gap-2.5 min-w-0">
							<h3
								class="text-base font-bold text-white group-hover:text-pink-300 transition-colors wrap-break-word"
							>
								{roundGroup.round}
							</h3>
							<span class="text-xs px-2 py-0.5 rounded bg-[#2C2C34] text-gray-300 shrink-0">
								{m.maps_count({ count: roundGroup.maps.length })}
							</span>
						</div>
						{#if selectedRound === 'ALL'}
							<ChevronDownIcon
								size={17}
								class="text-gray-400 group-hover:text-white shrink-0 transition-transform duration-200 {isOpen
									? 'rotate-180'
									: ''}"
							/>
						{/if}
					</button>
				{:else}
					<h3 class="flex-auto min-w-0 text-base font-bold text-white wrap-break-word">
						{roundGroup.round}
					</h3>
				{/if}

				{#if roundGroup.packUrl}
					<ExternalLink
						href={roundGroup.packUrl}
						class="px-3 py-1.5 rounded-xl text-xs font-semibold bg-emerald-600 hover:bg-emerald-700 text-white flex items-center gap-1.5 transition-colors shadow-sm shrink-0"
					>
						<DownloadIcon size={13} />
						{m.mappools_download()}
					</ExternalLink>
				{/if}
			</header>

			{#if isOpen && roundGroup.maps.length > 0}
				<div class="p-4 border-t border-[#383842] grid grid-cols-1 tablet-lg:grid-cols-2 gap-3">
					{#each roundGroup.maps as map, idx (`${roundGroup.round}-${map.slot}-${idx}`)}
						{@const isHighlighted = Boolean(
							highlightedTarget && matchesMapQuery(map, highlightedTarget)
						)}
						<div
							data-highlight={isHighlighted ? 'true' : undefined}
							class="group relative rounded-xl overflow-hidden transition-colors flex flex-col justify-between p-4 min-h-[108px] {isHighlighted
								? 'bg-pink-500/10 border border-pink-400/80 ring-1 ring-pink-400/70'
								: 'bg-[#1D1D22] border border-[#34343C] hover:border-pink-500/50'}"
						>
							{#if map.coverUrl || map.beatmapsetId}
								<img
									src={map.coverUrl ??
										`https://assets.ppy.sh/beatmaps/${map.beatmapsetId}/covers/cover.jpg`}
									alt=""
									class="absolute inset-0 w-full h-full object-cover opacity-20 group-hover:opacity-30 transition-opacity pointer-events-none"
									loading="lazy"
								/>
								<div
									class="absolute inset-0 bg-gradient-to-r from-[#18181D] via-[#18181D]/85 to-[#18181D]/65 pointer-events-none"
								></div>
							{/if}

							<div class="relative z-10 flex items-start justify-between gap-3">
								<div class="flex items-start gap-2.5 min-w-0">
									<span
										class="px-2 py-1 rounded-md text-xs font-extrabold border shrink-0 {slotColor(
											map.slot
										)}"
									>
										{map.slot}
									</span>
									<div class="min-w-0">
										{#if map.beatmapsetId && map.beatmapId}
											<a
												href={localHref(
													`/leaderboard/beatmapsets/${map.beatmapsetId}/${map.beatmapId}`
												)}
												class="text-sm font-bold text-white hover:text-pink-300 hover:underline line-clamp-2"
											>
												{map.title}
											</a>
										{:else}
											<p class="text-sm font-bold text-white line-clamp-2">{map.title}</p>
										{/if}
										<p
											class="text-xs text-gray-400 flex flex-wrap items-center gap-x-2 gap-y-0.5 mt-1"
										>
											{#if map.description}
												<span class="px-1.5 py-0.2 rounded bg-white/10 text-gray-200 font-medium">
													{map.description}
												</span>
											{/if}
											{#if map.mapper}
												<span>{m.mapped_by()} <span class="text-gray-200">{map.mapper}</span></span>
											{/if}
											{#if map.nominator}
												<span>{m.mappools_picked_by({ name: map.nominator })}</span>
											{/if}
										</p>
									</div>
								</div>

								{#if map.url}
									<ExternalLink
										href={map.url}
										class="p-1.5 rounded-lg bg-black/40 hover:bg-black/70 text-gray-300 hover:text-white shrink-0"
										ariaLabel={m.mappools_open_on_osu()}
									>
										<ExternalLinkIcon size={13} />
									</ExternalLink>
								{/if}
							</div>

							<div
								class="relative z-10 flex flex-wrap items-center gap-2 mt-3 text-[11px] text-gray-300"
							>
								{#if map.droidSr}
									<span
										class="px-2 py-0.5 rounded bg-pink-500/20 text-pink-200 font-bold flex items-center gap-1"
									>
										<StarIcon size={10} />
										Droid {map.droidSr.toFixed(2)}★
									</span>
								{/if}
								{#if map.sr}
									<span class="px-2 py-0.5 rounded bg-black/45 text-gray-200 font-semibold">
										PC {map.sr.toFixed(2)}★
									</span>
								{/if}
								{#if map.bpm}
									<span class="px-1.5 py-0.5 rounded bg-black/35 text-gray-300">{map.bpm} BPM</span>
								{/if}
								{#if map.length}
									<span class="px-1.5 py-0.5 rounded bg-black/35 text-gray-300">{map.length}</span>
								{/if}
								{#if map.cs !== undefined}
									<span class="px-1.5 py-0.5 rounded bg-black/35 text-gray-400">CS {map.cs}</span>
								{/if}
								{#if map.ar !== undefined}
									<span class="px-1.5 py-0.5 rounded bg-black/35 text-gray-400">AR {map.ar}</span>
								{/if}
								{#if map.od !== undefined}
									<span class="px-1.5 py-0.5 rounded bg-black/35 text-gray-400">OD {map.od}</span>
								{/if}
							</div>
						</div>
					{/each}
				</div>
			{/if}
		</section>
	{/each}
</div>
