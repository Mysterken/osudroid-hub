<script lang="ts">
	import Flags from '#lib/components/tournaments/Flags.svelte';
	import PlayerAvatars from '#lib/components/tournaments/PlayerAvatars.svelte';
	import PlayerName from '#lib/components/tournaments/PlayerName.svelte';
	import type { TournamentFormat, TournamentStanding } from '#lib/models/tournament.ts';
	import { m } from '#lib/paraglide/messages.js';
	import { getRankSquare } from '#lib/utils/leaderboard.ts';
	import {
		findMatchedAlias,
		isLinkedPlayer,
		type UidAliases
	} from '#lib/utils/tournamentAliases.ts';

	let {
		entries,
		format,
		uidAliases = {},
		highlightedTarget = null
	}: {
		entries: TournamentStanding[];
		format: TournamentFormat;
		uidAliases?: UidAliases;
		highlightedTarget?: string | null;
	} = $props();

	const LABELS = [m.podium_first, m.podium_second, m.podium_third];
	const isLinked = (entry: TournamentStanding) =>
		entry.teamName?.toLowerCase() === highlightedTarget ||
		entry.players.some((player) => isLinkedPlayer(uidAliases, player, highlightedTarget));
</script>

<ol
	class="grid gap-2 tablet-sm:gap-3 desktop-sm:gap-4 {['', 'grid-cols-2', 'grid-cols-3'][
		entries.length - 1
	] ?? ''} tablet-sm:grid-cols-3"
>
	{#each entries as entry, i (i)}
		{const rank = $derived(entry.placementRank ?? i + 1)}
		{const highlighted = $derived(Boolean(highlightedTarget) && isLinked(entry))}
		<li
			data-highlight={highlighted ? 'true' : undefined}
			class="relative flex min-w-0 flex-col items-center gap-2 rounded-xl border bg-[#2A2A2A] px-1 pt-4 pb-3 text-center tablet-sm:flex-row tablet-sm:gap-3 tablet-sm:px-3.5 tablet-sm:pt-7 tablet-sm:pb-4 tablet-sm:text-left desktop-sm:gap-4 desktop-sm:px-5 {highlighted
				? 'border-pink-400 ring-1 ring-pink-400'
				: 'border-[#3C3C3C]'}"
		>
			<span
				class="absolute -top-px -left-px grid size-5 place-items-center rounded-tl-xl rounded-br-lg text-xs font-bold tablet-sm:size-6.5 tablet-sm:text-sm {getRankSquare(
					rank
				)}"
			>
				<span aria-hidden="true">{rank}</span>
				<span class="sr-only">{LABELS[rank - 1]?.() ?? rank}</span>
			</span>
			<PlayerAvatars players={entry.players} large />
			<div class="flex w-full min-w-0 flex-col gap-1">
				{#if entry.teamName}
					<p
						class="text-[13px] leading-tight max-tablet-sm:tracking-tight tablet-sm:text-sm font-bold wrap-anywhere text-white desktop-sm:text-base"
					>
						{entry.teamName}
					</p>
				{/if}
				{#if format === 'country' || (entry.players.length > 1 && !entry.players.some((p) => p.countryCode))}
					<p class="flex justify-center tablet-sm:justify-start">
						<Flags
							players={entry.players}
							countryCode={entry.countryCode}
							country={entry.country}
							{format}
						/>
					</p>
				{/if}
				<ul class="flex flex-col gap-1">
					{#each entry.players as player, j (j)}
						<li
							class="flex items-center justify-center gap-1 text-xs max-tablet-sm:tracking-tight tablet-sm:gap-1.5 tablet-sm:text-[13px] leading-tight tablet-sm:justify-start {entry
								.players.length === 1
								? 'max-tablet-sm:flex-col'
								: ''}"
						>
							{#if format !== 'country'}
								<Flags
									players={[player]}
									countryCode={entry.players.length === 1 ? entry.countryCode : undefined}
									country={entry.players.length === 1 ? entry.country : undefined}
								/>
							{/if}
							<PlayerName
								{...player}
								alias={findMatchedAlias(uidAliases, player.uid, player.username, highlightedTarget)}
								class={entry.teamName
									? 'text-gray-300'
									: 'text-[13px] font-bold text-white tablet-sm:text-sm desktop-sm:text-base'}
							/>
						</li>
					{/each}
				</ul>
			</div>
		</li>
	{/each}
</ol>
