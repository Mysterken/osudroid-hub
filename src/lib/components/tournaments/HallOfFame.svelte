<script lang="ts">
	import Segmented from '#lib/components/ui/Segmented.svelte';
	import type { HallOfFameEntry } from '#lib/models/tournament.ts';
	import { m } from '#lib/paraglide/messages.js';
	import { getRankColor } from '#lib/utils/leaderboard.ts';
	import { localHref } from '#lib/utils/localHref.ts';
	import { formatPlacement } from '#lib/utils/tournamentLabels.ts';
	import { getPlayerAvatarUrl } from '#lib/utils/user.ts';
	import { ChevronRightIcon, CrownIcon } from '@lucide/svelte';

	type SortKey = 'titles' | 'podiums' | 'appearances';
	const SHOWN = 8;

	let { entries }: { entries: HallOfFameEntry[] } = $props();
	let isOpen = $state(false);
	let sortBy = $state<SortKey>('titles');

	/** The chosen count first, the others for players who share it. */
	const ORDER: Record<SortKey, SortKey[]> = {
		titles: ['titles', 'podiums', 'appearances'],
		podiums: ['podiums', 'titles', 'appearances'],
		appearances: ['appearances', 'titles', 'podiums']
	};
	const COUNT = {
		titles: m.titles_count,
		podiums: m.podiums_count,
		appearances: m.hof_editions_played
	};

	const shown = $derived(
		[...entries]
			.sort((a, b) => ORDER[sortBy].reduce((difference, key) => difference || b[key] - a[key], 0))
			.slice(0, SHOWN)
	);
	const faces = $derived(entries.filter((entry) => entry.uid).slice(0, 3));
</script>

<section class="rounded-xl border border-[#3C3C3C] bg-[#2A2A2A]">
	<h2>
		<button
			type="button"
			onclick={() => (isOpen = !isOpen)}
			aria-expanded={isOpen}
			class="flex min-h-11.5 w-full cursor-pointer items-center gap-3 rounded-xl px-3.5 text-left text-sm font-semibold text-white hover:bg-[#333] tablet-sm:min-h-13 tablet-sm:px-4 tablet-sm:text-[15px]"
		>
			<CrownIcon size={18} class="shrink-0 text-yellow-400" aria-hidden="true" />
			<span class="grow">{m.hof_title()}</span>
			<span class="flex gap-1 tablet-sm:gap-1.5" aria-hidden="true">
				{#each faces as { uid } (uid)}
					<img
						src={getPlayerAvatarUrl(uid!, 128)}
						alt=""
						class="size-6 rounded bg-[#3C3C3C] object-cover tablet-sm:size-7"
					/>
				{/each}
			</span>
			<ChevronRightIcon
				size={18}
				class="shrink-0 text-gray-400 transition-transform {isOpen ? 'rotate-90' : ''}"
				aria-hidden="true"
			/>
		</button>
	</h2>

	{#if isOpen}
		<div class="flex flex-col gap-3 border-t border-[#3C3C3C] p-3 tablet-sm:p-4">
			<div class="flex flex-wrap items-center justify-between gap-3">
				<p class="text-xs text-gray-400 tablet-sm:text-[13px]">{m.hof_subtitle()}</p>
				<Segmented
					label={m.archive_sort_by()}
					value={sortBy}
					options={[
						{ value: 'titles', label: m.hof_titles() },
						{ value: 'podiums', label: m.hof_podiums() },
						{ value: 'appearances', label: m.hof_played() }
					]}
					onchange={(key) => (sortBy = key)}
					class="max-tablet-sm:w-full"
				/>
			</div>
			<ol class="grid gap-x-6 tablet-sm:grid-flow-col tablet-sm:grid-cols-2 tablet-sm:grid-rows-4">
				{#each shown as entry, i (`${entry.uid ?? ''}:${entry.username}`)}
					<li
						title={m.hof_summary({
							titles: entry.titles,
							podiums: entry.podiums,
							appearances: entry.appearances,
							best: formatPlacement(entry.bestPlacement)
						})}
						class="flex min-h-11 items-center gap-2.5 border-[#3C3C3C] py-1.5 text-sm not-first:border-t tablet-sm:nth-[5]:border-t-0"
					>
						<span class="w-6 shrink-0 text-center font-bold {getRankColor(i + 1)}">{i + 1}</span>
						{#if entry.uid}
							<img
								src={getPlayerAvatarUrl(entry.uid, 128)}
								alt=""
								loading="lazy"
								class="size-8 shrink-0 rounded-md bg-[#3C3C3C] object-cover"
							/>
						{:else}
							<span
								class="grid size-8 shrink-0 place-items-center rounded-md bg-[#3C3C3C] text-xs font-bold text-gray-300"
								aria-hidden="true"
							>
								{entry.username.slice(0, 1).toUpperCase()}
							</span>
						{/if}
						{#if entry.countryCode}
							<span class="fi fi-{entry.countryCode.toLowerCase()} shrink-0 rounded-xs"></span>
						{/if}
						{#if entry.uid}
							<a
								href={localHref(`/users/${entry.uid}`)}
								class="min-w-0 grow font-semibold wrap-anywhere text-white hover:text-pink-300"
							>
								{entry.username}
							</a>
						{:else}
							<span class="min-w-0 grow font-semibold wrap-anywhere text-white">
								{entry.username}
							</span>
						{/if}
						<span class="shrink-0 text-right text-[13px] font-semibold text-gray-200">
							{COUNT[sortBy]({ count: entry[sortBy] })}
						</span>
					</li>
				{/each}
			</ol>
		</div>
	{/if}
</section>
