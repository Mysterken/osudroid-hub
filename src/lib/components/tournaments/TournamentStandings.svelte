<script lang="ts">
	import Flags from '#lib/components/tournaments/Flags.svelte';
	import PlayerAvatars from '#lib/components/tournaments/PlayerAvatars.svelte';
	import PlayerName from '#lib/components/tournaments/PlayerName.svelte';
	import TabSearch from '#lib/components/tournaments/TabSearch.svelte';
	import TournamentPodium from '#lib/components/tournaments/TournamentPodium.svelte';
	import SelectBox from '#lib/components/ui/SelectBox.svelte';
	import type { Tournament } from '#lib/models/tournament.ts';
	import { m } from '#lib/paraglide/messages.js';
	import { getRankColor } from '#lib/utils/leaderboard.ts';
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
	import { formatPlacement } from '#lib/utils/tournamentLabels.ts';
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

	function labelOf({ current, placement }: CurrentStanding): string {
		if (current?.stillIn) return m.standings_still_in();
		return formatPlacement(current?.label ?? placement);
	}

	function colorOf({ current, placementRank }: CurrentStanding): string {
		if (current?.stillIn) return 'text-emerald-400';
		const rank = current?.place ?? placementRank ?? 999;
		return rank <= 3 ? getRankColor(rank) : 'text-gray-100';
	}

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
			labelOf(entry),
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

	const isDefaultOrder = $derived(sortBy === 'placement' && !isReversed);
	const listed = $derived(
		tournament.standings
			// The top 3 stand above the list, unless it is searched or in another order
			.filter((entry) => (query ? isFound(entry) : !isDefaultOrder || !podium.includes(entry)))
			.toSorted((a, b) => (isReversed ? -1 : 1) * COMPARE[sortBy](a, b))
	);

	/** By placement, a phone shows each one once, above those who share it. */
	const groups = $derived.by(() => {
		if (sortBy !== 'placement') return [{ label: '', entries: listed }];
		const result: { label: string; entries: CurrentStanding[] }[] = [];
		for (const entry of listed) {
			const label = labelOf(entry);
			if (result.at(-1)?.label !== label) result.push({ label, entries: [] });
			result.at(-1)!.entries.push(entry);
		}
		return result;
	});

	const isHighlighted = (entry: CurrentStanding) =>
		highlightedTarget !== null &&
		(entry.teamName?.toLowerCase() === highlightedTarget ||
			entry.players.some((player) => isLinkedPlayer(uidAliases, player, highlightedTarget)));
</script>

{#snippet seed(entry: CurrentStanding, classes: string)}
	{#if entry.seed || entry.players[0]?.rank}
		<span class="shrink-0 text-right text-xs whitespace-nowrap text-gray-300 {classes}">
			{#if entry.seed}
				{Number(entry.seed) ? m.seed_value({ seed: entry.seed }) : entry.seed}
			{/if}
			{#if entry.players[0]?.rank}
				<span title={m.standings_seed_rank()}>#{entry.players[0].rank}</span>
			{/if}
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
	<TournamentPodium entries={podium} format={tournament.format} {uidAliases} {highlightedTarget} />
{/if}

{#if tournament.standings.length > podium.length || query || !podium.length}
	<section class="flex flex-col gap-2.5 tablet-sm:gap-3">
		<div class="flex items-center justify-between gap-3">
			<h2 class="text-[15px] font-semibold text-gray-200 tablet-sm:text-base">
				{hasCurrentStandings(tournament) ? m.standings_title_current() : m.standings_title()}
				{#if listed.length}
					<span class="ml-1 text-[13px] font-normal text-gray-400">
						{query ? listed.length : tournament.standings.length}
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

		{#if listed.length === 0}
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
			<div class="flex flex-col gap-2.5 tablet-sm:grid tablet-sm:grid-cols-3 desktop-sm:gap-3">
				{#each groups as group, g (g)}
					{#if group.label}
						<h3 class="px-0.5 text-[13px] font-semibold text-gray-300 tablet-sm:hidden">
							{group.label}
						</h3>
					{/if}
					<ul
						class="divide-y divide-[#3C3C3C] overflow-hidden rounded-xl border border-[#3C3C3C] bg-[#2A2A2A] tablet-sm:contents"
					>
						{#each group.entries as entry (entry)}
							{const highlighted = $derived(isHighlighted(entry))}
							{const country = $derived(countryOf(entry))}
							<li
								data-highlight={highlighted ? 'true' : undefined}
								class="flex min-h-13 min-w-0 flex-wrap content-center items-center gap-x-2.5 gap-y-2 px-3 py-2 tablet-sm:rounded-xl tablet-sm:border tablet-sm:bg-[#2A2A2A] tablet-sm:content-start tablet-sm:py-2.5 desktop-sm:flex-nowrap {highlighted
									? 'bg-pink-500/15 ring-1 ring-pink-400 ring-inset tablet-sm:border-pink-400'
									: 'tablet-sm:border-[#3C3C3C]'}"
							>
								<!-- On desktop the seed goes under the placement, which leaves room for long names -->
								<span
									class="flex shrink-0 gap-2 tablet-sm:w-full tablet-sm:items-baseline tablet-sm:justify-between desktop-sm:w-20 desktop-sm:flex-col desktop-sm:items-start desktop-sm:justify-center desktop-sm:gap-0.5 {group.label
										? 'max-tablet-sm:sr-only'
										: 'max-tablet-sm:w-16'}"
								>
									<span class="text-[13px] font-bold tablet-sm:text-sm {colorOf(entry)}">
										{labelOf(entry)}
									</span>
									{@render seed(entry, 'max-tablet-sm:hidden desktop-sm:text-left')}
								</span>
								<span
									class="flex min-w-0 grow basis-0 items-center gap-2.5 tablet-sm:basis-full desktop-sm:basis-0"
								>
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
														<PlayerName
															{...player}
															alias={findMatchedAlias(
																uidAliases,
																player.uid,
																player.username,
																query || highlightedTarget
															)}
														/>
													</span>
												{/each}
											</span>
										{:else}
											<span class="text-sm leading-tight">
												<PlayerName
													{...entry.players[0]}
													alias={findMatchedAlias(
														uidAliases,
														entry.players[0].uid,
														entry.players[0].username,
														query || highlightedTarget
													)}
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
								{@render seed(
									entry,
									'rounded-lg border border-[#4A4A4A] px-2 py-0.5 tablet-sm:hidden'
								)}
							</li>
						{/each}
					</ul>
				{/each}
			</div>
		{/if}
	</section>
{/if}
