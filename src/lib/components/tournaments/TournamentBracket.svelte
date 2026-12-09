<script lang="ts">
	import type { TournamentMatch } from '#lib/models/tournament.ts';
	import TeamAvatar from './TeamAvatar.svelte';
	import { SvelteMap } from 'svelte/reactivity';
	import { LayoutGridIcon, ListIcon, SearchIcon, TvIcon } from '@lucide/svelte';

	let {
		matches = [],
		onSelectMatch
	}: {
		matches: TournamentMatch[];
		onSelectMatch: (match: TournamentMatch) => void;
	} = $props();

	let viewMode = $state<'bracket' | 'list'>('bracket');
	let search = $state('');

	let filteredMatches = $derived.by(() => {
		const q = search.trim().toLowerCase();
		if (!q) return matches;
		return matches.filter(
			(m) =>
				m.teamA.toLowerCase().includes(q) ||
				m.teamB.toLowerCase().includes(q) ||
				m.round.toLowerCase().includes(q) ||
				(m.id?.toLowerCase().includes(q) ?? false)
		);
	});

	const ROUND_ORDER = [
		'play-off',
		'group stage',
		'round of 32',
		'round 1',
		'round of 16',
		'quarterfinals',
		'semifinals',
		'finals',
		'losers round of 32',
		'losers round of 16',
		'losers quarterfinals',
		'losers semifinals',
		'losers finals',
		'grand finals'
	];

	function sortRoundNames(a: string, b: string): number {
		const ia = ROUND_ORDER.findIndex((r) => a.toLowerCase().includes(r));
		const ib = ROUND_ORDER.findIndex((r) => b.toLowerCase().includes(r));
		if (ia !== -1 && ib !== -1) return ia - ib;
		if (ia !== -1) return -1;
		if (ib !== -1) return 1;
		return a.localeCompare(b);
	}

	function groupByRound(list: TournamentMatch[]) {
		const map = new SvelteMap<string, TournamentMatch[]>();
		for (const m of list) {
			const existing = map.get(m.round) ?? [];
			existing.push(m);
			map.set(m.round, existing);
		}
		return [...map.entries()]
			.sort(([a], [b]) => sortRoundNames(a, b))
			.map(([round, roundMatches]) => ({ round, matches: roundMatches }));
	}

	let upperRounds = $derived(
		groupByRound(
			filteredMatches.filter((m) => !m.bracket || m.bracket === 'upper' || m.bracket === 'group')
		)
	);
	let lowerRounds = $derived(groupByRound(filteredMatches.filter((m) => m.bracket === 'lower')));
	let grandFinalRounds = $derived(
		groupByRound(filteredMatches.filter((m) => m.bracket === 'grand_finals'))
	);
</script>

{#snippet matchCard(m: TournamentMatch)}
	{@const aWon = m.scoreA > m.scoreB}
	{@const bWon = m.scoreB > m.scoreA}
	{@const playersA = m.playersA?.length
		? m.playersA
		: m.uidA
			? [{ username: m.teamA, uid: m.uidA }]
			: []}
	{@const playersB = m.playersB?.length
		? m.playersB
		: m.uidB
			? [{ username: m.teamB, uid: m.uidB }]
			: []}
	<button
		type="button"
		onclick={() => onSelectMatch(m)}
		class="w-full text-left bg-[#1C1C21] hover:bg-[#25252D] border border-[#34343D] hover:border-pink-500/60 rounded-xl overflow-hidden transition-colors cursor-pointer"
	>
		<div
			class="px-2.5 py-1 bg-[#16161B] border-b border-[#2D2D35] flex items-center justify-between text-[11px] text-gray-400"
		>
			<span class="font-bold text-pink-300">{m.id ?? m.round}</span>
			<span class="flex items-center gap-1.5">
				{#if m.resultType === 'wbd'}
					<span
						class="px-1.5 py-0.2 rounded bg-amber-500/15 text-amber-300 text-[10px] font-semibold"
						title="Win by Default"
					>
						WBD
					</span>
				{:else if m.resultType === 'forfeit'}
					<span
						class="px-1.5 py-0.2 rounded bg-rose-500/15 text-rose-300 text-[10px] font-semibold"
						title="Forfeit"
					>
						FF
					</span>
				{:else if m.resultType === 'dq'}
					<span
						class="px-1.5 py-0.2 rounded bg-red-500/20 text-red-300 text-[10px] font-semibold"
						title="Disqualified"
					>
						DQ
					</span>
				{/if}
				{#if (m.maps?.length ?? 0) > 0}
					<span
						class="px-1.5 py-0.2 rounded bg-pink-500/15 text-pink-200 text-[10px] font-semibold"
					>
						{m.maps?.length} maps
					</span>
				{/if}
				{#if m.vodUrl}
					<TvIcon size={11} class="text-rose-400" />
				{/if}
				<span>{m.date ?? ''}</span>
			</span>
		</div>

		<div class="divide-y divide-[#2B2B33] text-xs">
			<div
				class="px-2.5 py-1.5 flex items-center justify-between gap-2 {aWon ? 'bg-amber-500/5' : ''}"
			>
				<span class="flex items-center gap-1.5 min-w-0">
					{#if playersA.length > 0}
						<TeamAvatar players={playersA} teamName={m.teamA} size="xs" highlight={aWon} />
					{/if}
					{#if m.countryA}
						<span class="fi fi-{m.countryA.toLowerCase()} rounded-xs shrink-0"></span>
					{/if}
					<span class="truncate {aWon ? 'font-bold text-white' : 'text-gray-300'}">{m.teamA}</span>
				</span>
				<span
					class="font-extrabold px-1.5 py-0.5 rounded {aWon
						? 'text-amber-300 bg-amber-500/15'
						: 'text-gray-400'}"
				>
					{m.scoreA}
				</span>
			</div>

			<div
				class="px-2.5 py-1.5 flex items-center justify-between gap-2 {bWon ? 'bg-amber-500/5' : ''}"
			>
				<span class="flex items-center gap-1.5 min-w-0">
					{#if playersB.length > 0}
						<TeamAvatar players={playersB} teamName={m.teamB} size="xs" highlight={bWon} />
					{/if}
					{#if m.countryB}
						<span class="fi fi-{m.countryB.toLowerCase()} rounded-xs shrink-0"></span>
					{/if}
					<span class="truncate {bWon ? 'font-bold text-white' : 'text-gray-300'}">{m.teamB}</span>
				</span>
				<span
					class="font-extrabold px-1.5 py-0.5 rounded {bWon
						? 'text-amber-300 bg-amber-500/15'
						: 'text-gray-400'}"
				>
					{m.scoreB}
				</span>
			</div>
		</div>
	</button>
{/snippet}

{#snippet bracketColumns(
	title: string,
	columns: { round: string; matches: TournamentMatch[] }[],
	accentClass: string
)}
	{#if columns.length > 0}
		<div class="bg-[#24242A] border border-[#383842] rounded-2xl p-4">
			<h3 class="text-sm font-extrabold uppercase tracking-wider mb-3 {accentClass}">{title}</h3>
			<div class="flex gap-4 overflow-x-auto pb-2">
				{#each columns as col (col.round)}
					<div class="w-60 shrink-0 flex flex-col gap-2.5">
						<div
							class="px-3 py-1.5 rounded-lg bg-[#18181D] border border-[#32323A] text-xs font-bold text-white flex items-center justify-between"
						>
							<span>{col.round}</span>
							<span class="text-gray-400">{col.matches.length}</span>
						</div>
						<div class="flex flex-col gap-2">
							{#each col.matches as m, idx (`${col.round}-${m.id ?? idx}-${m.teamA}-${m.teamB}`)}
								{@render matchCard(m)}
							{/each}
						</div>
					</div>
				{/each}
			</div>
		</div>
	{/if}
{/snippet}

<div class="flex flex-col gap-4">
	<div
		class="flex flex-col tablet-sm:flex-row tablet-sm:items-center justify-between gap-3 bg-[#2A2A2A] border border-[#3C3C3C] rounded-2xl p-4"
	>
		<div class="relative w-full tablet-sm:w-72">
			<SearchIcon size={15} class="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
			<input
				type="search"
				bind:value={search}
				placeholder="Search player, match ID, round..."
				class="w-full pl-8 pr-3 py-1.5 bg-[#1D1D1D] border border-[#3C3C3C] rounded-lg text-sm text-white placeholder-gray-400 focus:outline-none focus:border-pink-500"
			/>
		</div>

		<div class="flex items-center gap-2">
			<button
				type="button"
				onclick={() => (viewMode = 'bracket')}
				class="px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition-colors {viewMode ===
				'bracket'
					? 'bg-pink-600 text-white'
					: 'bg-[#1D1D1D] text-gray-300 hover:bg-[#333333]'}"
			>
				<LayoutGridIcon size={14} />
				Interactive Bracket
			</button>
			<button
				type="button"
				onclick={() => (viewMode = 'list')}
				class="px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition-colors {viewMode ===
				'list'
					? 'bg-pink-600 text-white'
					: 'bg-[#1D1D1D] text-gray-300 hover:bg-[#333333]'}"
			>
				<ListIcon size={14} />
				Match List
			</button>
		</div>
	</div>

	{#if filteredMatches.length === 0}
		<div
			class="bg-[#2A2A2A] border border-[#3C3C3C] rounded-2xl py-12 text-center text-sm text-gray-400"
		>
			No matching matches found.
		</div>
	{:else if viewMode === 'bracket'}
		{@render bracketColumns('Grand Finals', grandFinalRounds, 'text-amber-300')}
		{@render bracketColumns('Upper Bracket / Main Stage', upperRounds, 'text-sky-300')}
		{@render bracketColumns('Lower Bracket', lowerRounds, 'text-rose-300')}
	{:else}
		<div class="bg-[#2A2A2A] border border-[#3C3C3C] rounded-2xl overflow-hidden">
			<div class="overflow-x-auto">
				<table class="w-full text-sm">
					<thead class="bg-[#1A1A1A] text-gray-400 border-b border-gray-700">
						<tr>
							<th class="px-4 py-3 text-left font-semibold">Match</th>
							<th class="px-4 py-3 text-left font-semibold">Round</th>
							<th class="px-4 py-3 text-right font-semibold">Player 1</th>
							<th class="px-4 py-3 text-center font-semibold">Score</th>
							<th class="px-4 py-3 text-left font-semibold">Player 2</th>
							<th class="px-4 py-3 text-left font-semibold">Referee</th>
						</tr>
					</thead>
					<tbody>
						{#each filteredMatches as m, i (`list-${m.id ?? i}-${m.teamA}-${m.teamB}`)}
							<tr
								onclick={() => onSelectMatch(m)}
								class="border-b border-gray-800 hover:bg-[#333333] cursor-pointer transition-colors"
							>
								<td class="px-4 py-3 font-bold text-pink-300 whitespace-nowrap">
									<span>{m.id ?? '—'}</span>
									{#if m.resultType === 'wbd'}
										<span
											class="ml-1.5 px-1.5 py-0.2 rounded bg-amber-500/15 text-amber-300 text-[10px] font-semibold"
											title="Win by Default"
										>
											WBD
										</span>
									{:else if m.resultType === 'forfeit'}
										<span
											class="ml-1.5 px-1.5 py-0.2 rounded bg-rose-500/15 text-rose-300 text-[10px] font-semibold"
											title="Forfeit"
										>
											FF
										</span>
									{:else if m.resultType === 'dq'}
										<span
											class="ml-1.5 px-1.5 py-0.2 rounded bg-red-500/20 text-red-300 text-[10px] font-semibold"
											title="Disqualified"
										>
											DQ
										</span>
									{/if}
									{#if (m.maps?.length ?? 0) > 0}
										<span
											class="ml-1.5 px-1.5 py-0.2 rounded bg-pink-500/15 text-pink-200 text-[10px] font-semibold"
										>
											{m.maps?.length} maps
										</span>
									{/if}
								</td>
								<td class="px-4 py-3 text-gray-300 whitespace-nowrap">{m.round}</td>
								<td
									class="px-4 py-3 text-right font-semibold {m.scoreA > m.scoreB
										? 'text-amber-300'
										: 'text-white'}"
								>
									{m.teamA}
								</td>
								<td class="px-4 py-3 text-center font-black whitespace-nowrap">
									{m.scoreA} - {m.scoreB}
								</td>
								<td
									class="px-4 py-3 text-left font-semibold {m.scoreB > m.scoreA
										? 'text-amber-300'
										: 'text-white'}"
								>
									{m.teamB}
								</td>
								<td class="px-4 py-3 text-gray-400 whitespace-nowrap">{m.referee ?? '—'}</td>
							</tr>
						{/each}
					</tbody>
				</table>
			</div>
		</div>
	{/if}
</div>
