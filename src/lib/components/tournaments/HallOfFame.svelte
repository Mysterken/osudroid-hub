<script lang="ts">
	import { m } from '#lib/paraglide/messages.js';
	import { formatPlacement } from '#lib/utils/tournamentLabels.ts';
	import type { HallOfFameEntry } from '#lib/models/tournament.ts';
	import { localHref } from '#lib/utils/localHref.ts';
	import { getPlayerAvatarUrl } from '#lib/utils/user.ts';
	import { ChevronDownIcon, CrownIcon, MedalIcon } from '@lucide/svelte';

	type HofSortKey = 'titles' | 'podiums' | 'appearances';

	let { entries = [] }: { entries: HallOfFameEntry[] } = $props();
	let sortBy = $state<HofSortKey>('titles');
	let isOpen = $state(typeof window !== 'undefined' ? window.innerWidth >= 640 : true);
	let showAllMobile = $state(false);

	const SORT_OPTIONS: { key: HofSortKey; label: string }[] = [
		{ key: 'titles', label: m.hof_titles() },
		{ key: 'podiums', label: m.hof_podiums() },
		{ key: 'appearances', label: m.hof_played() }
	];

	let sortedEntries = $derived.by(() => {
		const copy = [...entries];
		copy.sort((a, b) => {
			if (sortBy === 'podiums') {
				return b.podiums - a.podiums || b.titles - a.titles || b.appearances - a.appearances;
			}
			if (sortBy === 'appearances') {
				return b.appearances - a.appearances || b.titles - a.titles || b.podiums - a.podiums;
			}
			return b.titles - a.titles || b.podiums - a.podiums || b.appearances - a.appearances;
		});
		return copy;
	});
</script>

{#if entries.length > 0}
	<section class="bg-[#2A2A2A] border border-[#3C3C3C] rounded-2xl p-5">
		<div class="flex flex-wrap items-center justify-between gap-3 {isOpen ? 'mb-4' : ''}">
			<button
				type="button"
				onclick={() => (isOpen = !isOpen)}
				aria-expanded={isOpen}
				class="flex items-center gap-2.5 text-left cursor-pointer group"
			>
				<span
					class="flex items-center justify-center size-8 rounded-lg bg-amber-500/20 text-amber-400 shrink-0"
				>
					<CrownIcon size={18} />
				</span>
				<div>
					<h2
						class="text-lg font-bold text-white leading-tight flex items-center gap-1.5 group-hover:text-pink-300 transition-colors"
					>
						<span>{m.hof_title()}</span>
						<ChevronDownIcon
							size={16}
							class="text-gray-400 transition-transform duration-200 {isOpen ? 'rotate-180' : ''}"
						/>
					</h2>
					<p class="text-xs text-gray-400">
						{m.hof_subtitle()}
					</p>
				</div>
			</button>

			{#if isOpen}
				<div class="flex items-center gap-1 bg-[#1D1D1D] border border-[#353535] rounded-xl p-1">
					{#each SORT_OPTIONS as opt (opt.key)}
						<button
							type="button"
							onclick={() => (sortBy = opt.key)}
							class="px-2.5 py-1 rounded-lg text-xs font-semibold transition-colors cursor-pointer {sortBy ===
							opt.key
								? 'bg-pink-600 text-white'
								: 'text-gray-400 hover:text-white'}"
						>
							{opt.label}
						</button>
					{/each}
				</div>
			{/if}
		</div>

		{#if isOpen}
			<div class="grid grid-cols-1 tablet-sm:grid-cols-2 desktop-sm:grid-cols-4 gap-3">
				{#each sortedEntries.slice(0, 8) as entry, idx (`${entry.uid ?? 'nouid'}:${entry.username}:${idx}`)}
					<div
						title={m.hof_summary({
							titles: entry.titles,
							podiums: entry.podiums,
							appearances: entry.appearances,
							best: formatPlacement(entry.bestPlacement)
						})}
						class="{idx >= 3 && !showAllMobile
							? 'hidden tablet-sm:flex'
							: 'flex'} items-center gap-3 p-3 rounded-xl bg-[#1F1F1F] border {idx === 0
							? 'border-amber-500/50'
							: 'border-[#353535]'} hover:border-pink-500/40 transition-colors"
					>
						<span
							class="text-sm font-extrabold w-5 text-center shrink-0 {idx === 0
								? 'text-amber-400'
								: idx === 1
									? 'text-slate-300'
									: idx === 2
										? 'text-orange-400'
										: 'text-gray-500'}"
						>
							#{idx + 1}
						</span>

						{#if entry.uid}
							<img
								src={getPlayerAvatarUrl(entry.uid, 128)}
								alt={entry.username}
								class="size-10 rounded-xl object-cover bg-gray-800 shrink-0"
								loading="lazy"
							/>
						{/if}

						<div class="min-w-0 flex-1">
							<div class="flex items-center gap-1.5">
								{#if entry.countryCode}
									<span class="fi fi-{entry.countryCode.toLowerCase()} rounded-xs shrink-0"></span>
								{/if}
								{#if entry.uid}
									<a
										href={localHref(`/users/${entry.uid}`)}
										class="text-sm font-bold text-white hover:text-pink-300 truncate"
									>
										{entry.username}
									</a>
								{:else}
									<span class="text-sm font-bold text-white truncate">{entry.username}</span>
								{/if}
							</div>

							<div class="flex items-center gap-1.5 text-xs text-gray-400 mt-0.5 whitespace-nowrap">
								{#if sortBy === 'podiums'}
									<span class="text-slate-200 font-semibold flex items-center gap-1">
										<MedalIcon size={12} class="text-slate-300" />
										{m.podiums_count({ count: entry.podiums })}
									</span>
								{:else if sortBy === 'appearances'}
									<span class="text-pink-300 font-semibold">
										{m.hof_editions_played({ count: entry.appearances })}
									</span>
								{:else}
									<span class="text-amber-300 font-semibold flex items-center gap-1">
										<CrownIcon size={12} />
										{m.titles_count({ count: entry.titles })}
									</span>
								{/if}
							</div>
						</div>
					</div>
				{/each}
			</div>

			{#if sortedEntries.length > 3}
				<div class="mt-3 flex justify-center tablet-sm:hidden">
					<button
						type="button"
						onclick={() => (showAllMobile = !showAllMobile)}
						aria-expanded={showAllMobile}
						class="inline-flex items-center gap-1.5 h-[28px] px-3 rounded-full bg-white/[0.06] hover:bg-pink-500/15 border border-white/15 hover:border-pink-400/40 text-[11px] font-semibold text-gray-200 hover:text-white transition-all cursor-pointer"
					>
						<span>
							{showAllMobile
								? m.hof_show_top()
								: m.hof_show_all({ count: Math.min(8, sortedEntries.length) })}
						</span>
						<ChevronDownIcon
							size={13}
							class="text-pink-400 transition-transform duration-200 {showAllMobile
								? 'rotate-180'
								: ''}"
						/>
					</button>
				</div>
			{/if}
		{/if}
	</section>
{/if}
