<script lang="ts">
	import Flags from '#lib/components/tournaments/Flags.svelte';
	import TeamAvatar from '#lib/components/tournaments/TeamAvatar.svelte';
	import { m } from '#lib/paraglide/messages.js';
	import type { HomeTournament } from '#lib/utils/homeTournaments.ts';
	import { getRankColor } from '#lib/utils/leaderboard.ts';
	import { localHref } from '#lib/utils/localHref.ts';
	import { getStandingRank } from '#lib/utils/tournamentRanking.ts';

	let { tournament }: { tournament: HomeTournament } = $props();
</script>

<!-- One panel on a phone and a desktop; on a tablet the title stands above three cards -->
<section
	class="rounded-xl border border-[#3C3C3C] bg-[#2A2A2A] tablet-sm:max-desktop-sm:border-0 tablet-sm:max-desktop-sm:bg-transparent"
>
	<h2
		class="px-3 pt-3 pb-1 text-[13px] font-semibold text-gray-200 tablet-sm:max-desktop-sm:p-0 tablet-sm:max-desktop-sm:pb-3 tablet-sm:max-desktop-sm:text-base desktop-sm:px-4"
	>
		{m.standings_title()}
	</h2>
	<ol
		class="tablet-sm:max-desktop-sm:grid tablet-sm:max-desktop-sm:grid-cols-3 tablet-sm:max-desktop-sm:gap-3"
	>
		{#each tournament.podium as entry, i (i)}
			{const rank = $derived(getStandingRank(entry))}
			<li
				class="flex min-h-11 items-center gap-2.5 border-[#3C3C3C] px-3 py-1.5 not-first:border-t tablet-sm:max-desktop-sm:rounded-xl tablet-sm:max-desktop-sm:border tablet-sm:max-desktop-sm:bg-[#2A2A2A] tablet-sm:max-desktop-sm:py-3"
			>
				<span class="w-6 shrink-0 text-center text-sm font-bold {getRankColor(rank)}">{rank}</span>
				<TeamAvatar players={entry.players} teamName={entry.teamName} size="sm" />
				<Flags
					players={entry.players}
					countryCode={entry.countryCode}
					country={entry.country}
					format={tournament.format}
				/>
				<span class="min-w-0 text-sm leading-tight font-semibold text-white wrap-anywhere">
					{#if entry.teamName}<span class="block">{entry.teamName}</span>{/if}
					<span class={entry.teamName ? 'block text-xs font-normal text-gray-400' : ''}>
						{#each entry.players as player, j (j)}
							{j > 0 ? ', ' : ''}{#if player.uid}<a
									href={localHref(`/users/${player.uid}`)}
									class="hover:text-pink-300 hover:underline"
								>
									{player.username}
								</a>{:else}{player.username}{/if}
						{/each}
					</span>
				</span>
			</li>
		{/each}
	</ol>
</section>
