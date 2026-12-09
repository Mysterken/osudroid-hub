<script lang="ts">
	import type { TournamentMappoolRound } from '#lib/models/tournament.ts';
	import ExternalLink from '#lib/components/ui/ExternalLink.svelte';
	import { resolve } from '$app/paths';
	import { SvelteSet } from 'svelte/reactivity';
	import { ChevronDownIcon, DownloadIcon, ExternalLinkIcon, StarIcon } from '@lucide/svelte';

	let { mappools = [] }: { mappools: TournamentMappoolRound[] } = $props();

	let selectedRound = $state<string>('ALL');
	let hasInteracted = $state(false);
	let expandedRounds = new SvelteSet<string>();

	let visibleRounds = $derived(
		selectedRound === 'ALL' ? mappools : mappools.filter((r) => r.round === selectedRound)
	);

	function isRoundOpen(roundName: string, idx: number): boolean {
		if (selectedRound !== 'ALL') return true;
		if (!hasInteracted) return idx === 0;
		return expandedRounds.has(roundName);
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
		mappools.length > 0 && mappools.every((r, idx) => isRoundOpen(r.round, idx))
	);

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

<div class="flex flex-col gap-5">
	{#if mappools.length > 1}
		<div class="flex flex-wrap items-center justify-between gap-2">
			<div class="flex flex-wrap gap-2">
				<button
					type="button"
					onclick={() => (selectedRound = 'ALL')}
					class="px-3 py-1.5 rounded-xl text-xs font-semibold transition-colors cursor-pointer {selectedRound ===
					'ALL'
						? 'bg-pink-600 text-white'
						: 'bg-[#2A2A2A] text-gray-300 hover:bg-[#353535] border border-[#3C3C3C]'}"
				>
					All Rounds ({mappools.length})
				</button>
				{#each mappools as r (r.round)}
					<button
						type="button"
						onclick={() => (selectedRound = r.round)}
						class="px-3 py-1.5 rounded-xl text-xs font-semibold transition-colors cursor-pointer {selectedRound ===
						r.round
							? 'bg-pink-600 text-white'
							: 'bg-[#2A2A2A] text-gray-300 hover:bg-[#353535] border border-[#3C3C3C]'}"
					>
						{r.round} ({r.maps.length})
					</button>
				{/each}
			</div>

			{#if selectedRound === 'ALL'}
				<button
					type="button"
					onclick={toggleExpandAll}
					class="px-3 py-1.5 rounded-xl text-xs font-semibold bg-[#2A2A2A] hover:bg-[#353535] text-gray-300 hover:text-white border border-[#3C3C3C] transition-colors cursor-pointer shrink-0"
				>
					{allExpanded ? 'Collapse All' : 'Expand All'}
				</button>
			{/if}
		</div>
	{/if}

	{#each visibleRounds as roundGroup, rIdx (roundGroup.round)}
		{@const isOpen = isRoundOpen(roundGroup.round, rIdx)}
		<section class="bg-[#2A2A2A] border border-[#3C3C3C] rounded-2xl overflow-hidden">
			<header class="px-5 py-3.5 bg-[#1F1F24] flex flex-wrap items-center justify-between gap-3">
				<button
					type="button"
					onclick={() => toggleRound(roundGroup.round)}
					aria-expanded={isOpen}
					class="flex-1 min-w-0 flex items-center justify-between gap-2.5 text-left {selectedRound ===
					'ALL'
						? 'cursor-pointer group'
						: ''}"
				>
					<div class="flex items-center gap-2.5 min-w-0">
						<h3
							class="text-base font-bold text-white group-hover:text-pink-300 transition-colors truncate"
						>
							{roundGroup.round}
						</h3>
						<span class="text-xs px-2 py-0.5 rounded bg-[#2C2C34] text-gray-300 shrink-0">
							{roundGroup.maps.length} maps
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

				{#if roundGroup.packUrl}
					<ExternalLink
						href={roundGroup.packUrl}
						class="px-3 py-1.5 rounded-xl text-xs font-semibold bg-emerald-600 hover:bg-emerald-700 text-white flex items-center gap-1.5 transition-colors shadow-sm shrink-0"
					>
						<DownloadIcon size={13} />
						Download Mappool Pack
					</ExternalLink>
				{/if}
			</header>

			{#if isOpen}
				<div class="p-4 border-t border-[#383842] grid grid-cols-1 tablet-lg:grid-cols-2 gap-3">
					{#each roundGroup.maps as map, idx (`${roundGroup.round}-${map.slot}-${idx}`)}
						<div
							class="group relative rounded-xl overflow-hidden bg-[#1D1D22] border border-[#34343C] hover:border-pink-500/50 transition-colors flex flex-col justify-between p-4 min-h-[108px]"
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
												href={resolve(
													`leaderboard/beatmapsets/${map.beatmapsetId}/${map.beatmapId}`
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
												<span>mapped by <span class="text-gray-200">{map.mapper}</span></span>
											{/if}
											{#if map.nominator}
												<span>• picked by {map.nominator}</span>
											{/if}
										</p>
									</div>
								</div>

								{#if map.url}
									<ExternalLink
										href={map.url}
										class="p-1.5 rounded-lg bg-black/40 hover:bg-black/70 text-gray-300 hover:text-white shrink-0"
										ariaLabel="Open beatmap on osu!"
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
