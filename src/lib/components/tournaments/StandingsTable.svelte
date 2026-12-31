<script lang="ts">
	import Flags from '#lib/components/tournaments/Flags.svelte';
	import PlayerAvatars from '#lib/components/tournaments/PlayerAvatars.svelte';
	import PlayerName from '#lib/components/tournaments/PlayerName.svelte';
	import SeedLabel from '#lib/components/tournaments/SeedLabel.svelte';
	import type { TournamentFormat, TournamentPlayer } from '#lib/models/tournament.ts';
	import { m } from '#lib/paraglide/messages.js';
	import { getRankSquare } from '#lib/utils/leaderboard.ts';
	import { placeColor, placeLabel, type StandingsGroup } from '#lib/utils/standingsGroups.ts';
	import type { CurrentStanding } from '#lib/utils/tournamentCurrentStandings.ts';
	import {
		getStandingsEntityLabel,
		resolveTeamCountryDisplay
	} from '#lib/utils/tournamentFlags.ts';

	let {
		groups,
		isGrouped,
		podium,
		format,
		label,
		aliasOf,
		isHighlighted
	}: {
		groups: StandingsGroup[];
		/** Off in another order or a search, where neighbours have nothing in common. */
		isGrouped: boolean;
		podium: CurrentStanding[];
		format: TournamentFormat;
		/** What the table is about, for screen readers. */
		label: string;
		aliasOf: (player: TournamentPlayer) => string | undefined;
		isHighlighted: (entry: CurrentStanding) => boolean;
	} = $props();

	const entries = $derived(groups.flatMap((group) => group.entries));
	const hasTeams = $derived(entries.some((e) => e.teamName || e.players.length > 1));
	const countryOf = (entry: CurrentStanding) =>
		resolveTeamCountryDisplay(entry.players, entry.countryCode, entry.country, format);
	// Many unofficial events know neither countries nor seeds
	const hasDetails = $derived(hasTeams || entries.some((e) => countryOf(e).codes.length));
	const hasSeeds = $derived(entries.some((e) => e.seed || e.players[0]?.rank));

	const TINTS = ['bg-[#FFD43B]/8', 'bg-white/6', 'bg-[#FB923C]/9'];
	/** The number of a top 3 row, which only the order by place has. */
	const topRank = (entry: CurrentStanding) => {
		const index = isGrouped ? podium.indexOf(entry) : -1;
		return index < 0 ? undefined : (entry.placementRank ?? index + 1);
	};
	const HEAD =
		'px-2 py-2.5 text-left font-normal first:pl-4 last:pr-4 desktop-sm:px-3 desktop-sm:first:pl-5 desktop-sm:last:pr-5';
	const CELL = 'px-2 py-1.5 desktop-sm:px-3';
</script>

{#snippet place(entry: CurrentStanding)}
	{const rank = $derived(topRank(entry))}
	<!-- Stays in view while the rows that share this place scroll by, under the top bar -->
	<span class="sticky top-16 flex items-center {rank ? 'h-13' : 'min-h-9'}">
		{#if rank}
			<span
				class="grid size-7 place-items-center rounded text-sm font-bold {getRankSquare(rank)}"
				aria-hidden="true"
			>
				{rank}
			</span>
			<span class="sr-only">{placeLabel(entry)}</span>
		{:else}
			<span class="font-bold wrap-break-word {placeColor(entry)}">{placeLabel(entry)}</span>
		{/if}
	</span>
{/snippet}

<!-- overflow-clip and not hidden, which would keep the places from sticking to the window -->
<div class="relative overflow-clip rounded-xl border border-[#3C3C3C] bg-[#2A2A2A]">
	<table class="w-full border-collapse text-sm" aria-label={label}>
		<thead class="text-[13px] text-gray-300">
			<tr>
				<th scope="col" class="{HEAD} w-20 desktop-sm:w-34">{m.standings_place()}</th>
				<th scope="col" class={HEAD}>
					{hasTeams ? getStandingsEntityLabel(format) : m.player()}
				</th>
				{#if hasDetails}
					<th scope="col" class="{HEAD} {hasTeams ? 'w-[40%] desktop-sm:w-[46%]' : 'w-[34%]'}">
						{hasTeams ? m.players() : m.country()}
					</th>
				{/if}
				{#if hasSeeds}
					<th scope="col" class="{HEAD} text-right">{m.qualifiers_seed()}</th>
				{/if}
			</tr>
		</thead>
		{#each groups as group, g (g)}
			<tbody>
				{#each group.entries as entry, i (entry)}
					{const rank = $derived(topRank(entry))}
					{const highlighted = $derived(isHighlighted(entry))}
					<!-- On the cells: a row would also colour the place it shares with the rows below -->
					{const tint = $derived(
						highlighted ? 'bg-pink-500/15' : rank ? (TINTS[rank - 1] ?? '') : ''
					)}
					<tr
						data-highlight={highlighted ? 'true' : undefined}
						class="border-t {isGrouped && !i && !(rank && g)
							? 'border-[#6B6B6B]'
							: 'border-[#3C3C3C]'}"
					>
						{#if !i}
							<td
								rowspan={group.entries.length}
								class="{CELL} pl-4 align-top desktop-sm:pl-5 {group.entries.length === 1
									? tint
									: ''}"
							>
								{@render place(entry)}
							</td>
						{/if}
						<td class="{CELL} {tint} {rank ? 'h-16' : 'h-12'}">
							{#if i}<span class="sr-only">{group.label}</span>{/if}
							<span class="flex items-center gap-2.5 desktop-sm:gap-3">
								<PlayerAvatars players={entry.players} medium={Boolean(rank)} />
								<span
									class="leading-tight font-bold wrap-break-word text-white {rank
										? 'text-lg'
										: 'text-[15px]'}"
								>
									{#if entry.teamName}
										{entry.teamName}
									{:else if hasTeams}
										{entry.players.map((player) => player.username).join(' & ')}
									{:else}
										<PlayerName {...entry.players[0]} alias={aliasOf(entry.players[0])} whole />
									{/if}
								</span>
							</span>
						</td>
						{#if hasDetails}
							{const country = $derived(countryOf(entry))}
							<td class="{CELL} {tint} text-gray-200">
								{#if hasTeams}
									<span class="flex flex-wrap items-center gap-x-4 gap-y-1 leading-tight">
										{#if format === 'country' || !entry.players.some((p) => p.countryCode)}
											<Flags
												players={entry.players}
												countryCode={entry.countryCode}
												country={entry.country}
												{format}
											/>
										{/if}
										{#each entry.players as player, j (j)}
											<span class="inline-flex items-center gap-1.5">
												{#if format !== 'country'}<Flags players={[player]} />{/if}
												<PlayerName {...player} alias={aliasOf(player)} whole />
											</span>
										{/each}
									</span>
								{:else if country.codes.length}
									<span class="flex items-center gap-2">
										{#each country.codes as code (code)}
											<span
												class="fi fi-{code.toLowerCase()} shrink-0 rounded-xs"
												aria-hidden="true"
											></span>
										{/each}
										{country.label}
									</span>
								{/if}
							</td>
						{/if}
						{#if hasSeeds}
							<td
								class="{CELL} {tint} pr-4 text-right desktop-sm:pr-5 whitespace-nowrap text-gray-300"
							>
								<SeedLabel {entry} />
							</td>
						{/if}
					</tr>
				{/each}
			</tbody>
		{/each}
	</table>
</div>
