<script lang="ts">
	import GradeBadge from '#lib/components/tournaments/GradeBadge.svelte';
	import { m } from '#lib/paraglide/messages.js';
	import { formatDecimal } from '#lib/utils/format.ts';
	import { localHref } from '#lib/utils/localHref.ts';
	import { getRankingGrades, getRankingProfileUid } from '#lib/utils/tournamentRanking.ts';
	import type { TournamentRankingEntry } from '#lib/models/tournament.ts';
	import { TrophyIcon } from '@lucide/svelte';

	let {
		ranking,
		participantCount,
		summary,
		uidAliases = {},
		highlightedTarget = null
	}: {
		ranking: TournamentRankingEntry[];
		/** Size of the whole field, when the ranking holds only its top. */
		participantCount?: number;
		summary?: string;
		uidAliases?: Record<number, string[]>;
		/** Lowercased name to highlight. */
		highlightedTarget?: string | null;
	} = $props();

	const grades = $derived(getRankingGrades(ranking));
	const isPartial = $derived((participantCount ?? 0) > ranking.length);
	const hasBest5 = $derived(ranking.some((entry) => entry.best5 !== undefined));
	const hasRecent10 = $derived(ranking.some((entry) => entry.recent10 !== undefined));

	function isHighlighted(entry: TournamentRankingEntry): boolean {
		if (!highlightedTarget) return false;
		const uid = getRankingProfileUid(entry);
		return [entry.username, ...((uid && uidAliases[uid]) || [])].some(
			(name) => name.toLowerCase() === highlightedTarget
		);
	}

	function rankClass(rank: number): string {
		if (rank === 1) return 'text-amber-300';
		if (rank === 2) return 'text-slate-200';
		if (rank === 3) return 'text-orange-300';
		return 'text-pink-300';
	}
</script>

{#snippet value(amount: number | undefined, classes: string)}
	<td class="px-2 py-2.5 tablet-sm:px-4 text-right whitespace-nowrap tabular-nums {classes}">
		{amount === undefined ? '—' : formatDecimal(amount)}
	</td>
{/snippet}

<section class="bg-[#2A2A2A] border border-[#3C3C3C] rounded-2xl overflow-hidden">
	<div class="p-4 border-b border-[#383838] flex flex-col gap-1.5">
		<h2 class="text-lg font-bold text-white flex items-center gap-2">
			<TrophyIcon size={18} class="text-pink-400" />
			{m.ranking_title()}
		</h2>
		{#if isPartial}
			<p class="text-sm font-semibold text-amber-300">
				{m.ranking_partial({ count: ranking.length, total: participantCount ?? 0 })}
			</p>
		{/if}
		{#if summary}
			<p class="text-xs text-gray-400 whitespace-pre-line">{summary}</p>
		{/if}
	</div>

	<div class="overflow-x-auto">
		<table class="w-full text-sm">
			<thead class="bg-[#1A1A1A] text-gray-400 border-b border-gray-700">
				<tr>
					<th class="px-2 py-2.5 tablet-sm:px-4 text-left font-semibold w-px">#</th>
					<th class="px-2 py-2.5 tablet-sm:px-4 text-left font-semibold w-full">{m.player()}</th>
					<th class="px-2 py-2.5 tablet-sm:px-4 text-right font-semibold">{m.ranking_score()}</th>
					{#if hasBest5}
						<th class="px-2 py-2.5 tablet-sm:px-4 text-right font-semibold">Best5</th>
					{/if}
					{#if hasRecent10}
						<th class="px-2 py-2.5 tablet-sm:px-4 text-right font-semibold">Recent10</th>
					{/if}
				</tr>
			</thead>
			<tbody>
				{#each ranking as entry (`${entry.rank}:${entry.username}`)}
					{@const uid = getRankingProfileUid(entry)}
					{@const highlighted = isHighlighted(entry)}
					<tr
						data-highlight={highlighted ? 'true' : undefined}
						class="border-b border-gray-800 transition-colors {highlighted
							? 'bg-pink-500/15 ring-1 ring-inset ring-pink-400/70'
							: 'hover:bg-[#333333]'}"
					>
						<td class="px-2 py-2.5 tablet-sm:px-4 font-bold {rankClass(entry.rank)}">
							{entry.rank}
						</td>
						<td class="px-2 py-2.5 tablet-sm:px-4 break-all">
							<span class="flex flex-wrap items-center gap-x-2 gap-y-1">
								<span class="inline-flex items-center gap-2">
									{#if entry.countryCode}
										<span class="fi fi-{entry.countryCode.toLowerCase()} rounded-xs shrink-0"
										></span>
									{/if}
									{#if uid}
										<a
											href={localHref(`/users/${uid}`)}
											class="text-white font-medium hover:text-pink-300"
										>
											{entry.username}
										</a>
									{:else}
										<span class="text-white font-medium">{entry.username}</span>
									{/if}
								</span>
								{#if entry.grade}
									<GradeBadge grade={entry.grade} tier={grades.indexOf(entry.grade)} />
								{/if}
							</span>
						</td>
						{@render value(entry.score, 'font-bold text-white')}
						{#if hasBest5}
							{@render value(entry.best5, 'text-gray-300')}
						{/if}
						{#if hasRecent10}
							{@render value(entry.recent10, 'text-gray-300')}
						{/if}
					</tr>
				{/each}
			</tbody>
		</table>
	</div>
</section>
