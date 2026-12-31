<script lang="ts">
	import Flags from '#lib/components/tournaments/Flags.svelte';
	import PlayerAvatars from '#lib/components/tournaments/PlayerAvatars.svelte';
	import PlayerName from '#lib/components/tournaments/PlayerName.svelte';
	import SeedLabel from '#lib/components/tournaments/SeedLabel.svelte';
	import StandingsTable from '#lib/components/tournaments/StandingsTable.svelte';
	import TabSearch from '#lib/components/tournaments/TabSearch.svelte';
	import TournamentPodium from '#lib/components/tournaments/TournamentPodium.svelte';
	import SelectBox from '#lib/components/ui/SelectBox.svelte';
	import type { Tournament, TournamentPlayer } from '#lib/models/tournament.ts';
	import { m } from '#lib/paraglide/messages.js';
	import { groupByPlace, placeColor, placeLabel } from '#lib/utils/standingsGroups.ts';
	import {
		findMatchedAlias,
		isLinkedPlayer,
		type UidAliases
	} from '#lib/utils/tournamentAliases.ts';
	import {
		hasCurrentStandings,
		type CurrentStanding
	} from '#lib/utils/tournamentCurrentStandings.ts';
	import {
		getStandingsEntityLabel,
		resolveTeamCountryDisplay
	} from '#lib/utils/tournamentFlags.ts';
	import { ArrowDownIcon, ArrowUpIcon } from '@lucide/svelte';

	type SortKey = 'placement' | 'name' | 'country' | 'seed';

	let {
		tournament,
		podium,
		uidAliases,
		highlightedTarget
	}: {
		tournament: Omit<Tournament, 'standings'> & { standings: CurrentStanding[] };
		podium: CurrentStanding[];
		uidAliases: UidAliases;
		highlightedTarget: string | null;
	} = $props();

	let search = $state('');
	let sortBy = $state<SortKey>('placement');
	let isReversed = $state(false);

	const query = $derived(search.trim().toLowerCase());
	const countryOf = ({ players, countryCode, country }: CurrentStanding) =>
		resolveTeamCountryDisplay(players, countryCode, country, tournament.format);
	const nameOf = (entry: CurrentStanding) =>
		(entry.teamName || entry.players[0]?.username || '').toLowerCase();

	function seedNumber({ seed }: CurrentStanding): number {
		const digits = seed?.replace(/\D/g, '');
		return digits ? Number(digits) : Number.MAX_SAFE_INTEGER;
	}

	const COMPARE: Record<SortKey, (a: CurrentStanding, b: CurrentStanding) => number> = {
		placement: (a, b) =>
			(a.current?.group ?? a.placementRank ?? 999) - (b.current?.group ?? b.placementRank ?? 999),
		name: (a, b) => nameOf(a).localeCompare(nameOf(b)),
		country: (a, b) =>
			countryOf(a).label.toLowerCase().localeCompare(countryOf(b).label.toLowerCase()),
		seed: (a, b) =>
			seedNumber(a) - seedNumber(b) ||
			(a.players[0]?.rank ?? Number.MAX_SAFE_INTEGER) -
				(b.players[0]?.rank ?? Number.MAX_SAFE_INTEGER)
	};

	function isFound(entry: CurrentStanding): boolean {
		const texts = [
			entry.current ? undefined : entry.placement,
			placeLabel(entry),
			entry.teamName,
			entry.country,
			countryOf(entry).tooltip,
			...entry.players.map((player) => player.username)
		];
		return (
			texts.some((text) => text?.toLowerCase().includes(query)) ||
			entry.players.some((p) => findMatchedAlias(uidAliases, p.uid, p.username, query))
		);
	}

	const sorted = $derived(
		tournament.standings
			.filter((entry) => !query || isFound(entry))
			.toSorted((a, b) => (isReversed ? -1 : 1) * COMPARE[sortBy](a, b))
	);
	/** Without the top 3, which stand above the list unless it is searched or in another order. */
	const listed = $derived(
		query || sortBy !== 'placement' || isReversed
			? sorted
			: sorted.filter((entry) => !podium.includes(entry))
	);

	const isByPlace = $derived(sortBy === 'placement');
	/** By placement, a phone shows each one once, above those who share it. */
	const groups = $derived(isByPlace ? groupByPlace(listed) : [{ label: '', entries: listed }]);
	/** The table keeps the top 3, and writes the place on every row of a search. */
	const isGrouped = $derived(isByPlace && !query);
	const tableGroups = $derived(
		isGrouped
			? groupByPlace(sorted)
			: sorted.map((entry) => ({ label: placeLabel(entry), entries: [entry] }))
	);

	const title = $derived(
		hasCurrentStandings(tournament) ? m.standings_title_current() : m.standings_title()
	);
	const aliasOf = (player: TournamentPlayer) =>
		findMatchedAlias(uidAliases, player.uid, player.username, query || highlightedTarget);
	const isHighlighted = (entry: CurrentStanding) =>
		highlightedTarget !== null &&
		(entry.teamName?.toLowerCase() === highlightedTarget ||
			entry.players.some((player) => isLinkedPlayer(uidAliases, player, highlightedTarget)));
</script>

{#snippet seed(entry: CurrentStanding, classes: string)}
	{#if entry.seed || entry.players[0]?.rank}
		<span class="shrink-0 text-right text-xs whitespace-nowrap text-gray-300 {classes}">
			<SeedLabel {entry} />
		</span>
	{/if}
{/snippet}

<TabSearch
	bind:value={search}
	label={m.standings_filter_label()}
	placeholder={m.standings_filter_placeholder()}
	class="tablet-sm:w-85 desktop-sm:w-auto"
/>

{#if podium.length && !query}
	<!-- From a tablet up the top 3 are the first rows of the table -->
	<div class="tablet-sm:hidden">
		<TournamentPodium
			entries={podium}
			format={tournament.format}
			{uidAliases}
			{highlightedTarget}
		/>
	</div>
{/if}

<section
	class="flex flex-col gap-2.5 tablet-sm:gap-3 {sorted.length && !listed.length
		? 'max-tablet-sm:hidden'
		: ''}"
>
	<div class="flex items-center justify-between gap-3">
		<h2 class="text-[15px] font-semibold text-gray-200 tablet-sm:text-base">
			{title}
			{#if sorted.length}
				<span class="ml-1 text-[13px] font-normal text-gray-400">
					{query ? sorted.length : tournament.standings.length}
				</span>
			{/if}
		</h2>
		{#if tournament.standings.length > 1}
			<div class="flex shrink-0 gap-2">
				<SelectBox
					id="standings-sort"
					label={m.archive_sort_by()}
					value={sortBy}
					options={[
						{ value: 'placement', label: m.standings_placement() },
						{ value: 'name', label: getStandingsEntityLabel(tournament.format) },
						{ value: 'country', label: m.country() },
						{ value: 'seed', label: m.standings_seed_rank() }
					]}
					onchange={(value) => {
						sortBy = value as SortKey;
						isReversed = false;
					}}
				/>
				<button
					type="button"
					onclick={() => (isReversed = !isReversed)}
					aria-pressed={isReversed}
					aria-label={m.sort_reverse()}
					title={m.sort_reverse()}
					class="grid size-9 cursor-pointer place-items-center rounded-[10px] border border-[#3C3C3C] bg-[#2A2A2A] text-gray-200 hover:border-[#5A5A5A]"
				>
					{#if isReversed}<ArrowDownIcon size={16} />{:else}<ArrowUpIcon size={16} />{/if}
				</button>
			</div>
		{/if}
	</div>

	{#if sorted.length === 0}
		<p
			class="rounded-xl border border-[#3C3C3C] bg-[#2A2A2A] px-4 py-10 text-center text-sm text-gray-300"
		>
			{#if tournament.standings.length > 0}
				{m.standings_empty()}
			{:else if tournament.links.sheet}
				{m.standings_unavailable()}
			{:else}
				{m.standings_unknown()}
			{/if}
		</p>
	{:else}
		<div class="hidden tablet-sm:block">
			<StandingsTable
				groups={tableGroups}
				{isGrouped}
				{podium}
				format={tournament.format}
				label={title}
				{aliasOf}
				{isHighlighted}
			/>
		</div>
		<div class="flex flex-col gap-2.5 tablet-sm:hidden">
			{#each groups as group, g (g)}
				{#if group.label}
					<h3 class="px-0.5 text-[13px] font-semibold text-gray-300">
						{group.label}
					</h3>
				{/if}
				<ul
					class="divide-y divide-[#3C3C3C] overflow-hidden rounded-xl border border-[#3C3C3C] bg-[#2A2A2A]"
				>
					{#each group.entries as entry (entry)}
						{const highlighted = $derived(isHighlighted(entry))}
						{const country = $derived(countryOf(entry))}
						<li
							data-highlight={highlighted ? 'true' : undefined}
							class="flex min-h-13 min-w-0 flex-wrap content-center items-center gap-x-2.5 gap-y-2 px-3 py-2 {highlighted
								? 'bg-pink-500/15 ring-1 ring-pink-400 ring-inset'
								: ''}"
						>
							<span class="flex shrink-0 gap-2 {group.label ? 'sr-only' : 'w-16'}">
								<span class="text-[13px] font-bold {placeColor(entry)}">
									{placeLabel(entry)}
								</span>
							</span>
							<span class="flex min-w-0 grow basis-0 items-center gap-2.5">
								<PlayerAvatars players={entry.players} />
								<span class="flex min-w-0 flex-col gap-0.5">
									{#if entry.teamName}
										<span class="text-sm leading-tight font-bold wrap-anywhere text-white">
											{entry.teamName}
										</span>
									{/if}
									{#if entry.players.length > 1 || entry.teamName}
										<span
											class="flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-[13px] leading-tight text-gray-300"
											title={country.tooltip}
										>
											{#if tournament.format === 'country' || !entry.players.some((p) => p.countryCode)}
												<Flags
													players={entry.players}
													countryCode={entry.countryCode}
													country={entry.country}
													format={tournament.format}
												/>
											{/if}
											{#each entry.players as player, i (i)}
												<span class="inline-flex min-w-0 items-center gap-1.5">
													{#if tournament.format !== 'country'}<Flags players={[player]} />{/if}
													<PlayerName {...player} alias={aliasOf(player)} />
												</span>
											{/each}
										</span>
									{:else}
										<span class="text-sm leading-tight">
											<PlayerName
												{...entry.players[0]}
												alias={aliasOf(entry.players[0])}
												class="font-bold text-white"
											/>
										</span>
										{#if country.codes.length}
											<span class="flex items-center gap-1.5 text-[13px] text-gray-300">
												{#each country.codes as code (code)}
													<span
														class="fi fi-{code.toLowerCase()} shrink-0 rounded-xs"
														aria-hidden="true"
													></span>
												{/each}
												{country.label}
											</span>
										{/if}
									{/if}
								</span>
							</span>
							{@render seed(entry, 'rounded-lg border border-[#4A4A4A] px-2 py-0.5')}
						</li>
					{/each}
				</ul>
			{/each}
		</div>
	{/if}
</section>
