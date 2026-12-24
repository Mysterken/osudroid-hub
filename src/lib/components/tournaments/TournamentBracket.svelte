<script lang="ts">
	import type { TournamentMatch } from '#lib/models/tournament.ts';
	import TeamAvatar from './TeamAvatar.svelte';
	import { getMatchWinner, resolveTeamCountryDisplay } from '#lib/utils/tournamentFlags.ts';
	import { roundSlug } from '#lib/utils/tournamentUrl.ts';
	import { onDestroy, untrack } from 'svelte';
	import { SvelteMap, SvelteSet } from 'svelte/reactivity';
	import {
		ChevronLeftIcon,
		ChevronRightIcon,
		LayoutGridIcon,
		ListIcon,
		SearchIcon,
		TvIcon
	} from '@lucide/svelte';

	let {
		matches = [],
		uidAliases = {},
		viewMode = 'bracket',
		round = null,
		bracketHref,
		listHref,
		onSelectMatch,
		onRoundChange
	}: {
		matches: TournamentMatch[];
		uidAliases?: Record<number, string[]>;
		viewMode?: 'bracket' | 'list';
		/** Slug of the round to bring into view. */
		round?: string | null;
		bracketHref: string;
		listHref: string;
		onSelectMatch: (match: TournamentMatch) => void;
		/** Called with a round slug once the mobile bracket settles on another round. */
		onRoundChange: (round: string) => void;
	} = $props();

	let search = $state('');

	function sideMatchesQuery(
		q: string,
		teamName: string,
		uid?: number,
		players?: Array<{ uid?: number; username: string }>
	): boolean {
		if (teamName.toLowerCase().includes(q)) return true;
		if (uid && uidAliases[uid]?.some((a) => a.toLowerCase().includes(q))) return true;
		return (
			players?.some(
				(p) =>
					p.username.toLowerCase().includes(q) ||
					(p.uid ? uidAliases[p.uid]?.some((a) => a.toLowerCase().includes(q)) : false)
			) ?? false
		);
	}

	let filteredMatches = $derived.by(() => {
		const q = search.trim().toLowerCase();
		if (!q) return matches;
		return matches.filter(
			(m) =>
				sideMatchesQuery(q, m.teamA, m.uidA, m.playersA) ||
				sideMatchesQuery(q, m.teamB, m.uidB, m.playersB) ||
				m.round.toLowerCase().includes(q) ||
				(m.id?.toLowerCase().includes(q) ?? false)
		);
	});

	const ROUND_ORDER = [
		'qualifiers',
		'play-off',
		'group stage',
		'round of 64',
		'round of 32',
		'1st round',
		'2nd round',
		'round 1',
		'round of 16',
		'quarterfinals',
		'semifinals',
		'finals',
		'losers round of 32',
		'losers round of 16',
		'losers round 1',
		'losers quarterfinals',
		'losers round 2',
		'losers round 3',
		'losers round 4',
		'losers semifinals',
		'losers finals',
		'cross bracket finals',
		'3rd place match',
		'grand finals'
	];

	function sortRoundNames(a: string, b: string): number {
		const al = a.toLowerCase();
		const bl = b.toLowerCase();
		const exactA = ROUND_ORDER.indexOf(al);
		const exactB = ROUND_ORDER.indexOf(bl);
		const ia = exactA !== -1 ? exactA : ROUND_ORDER.findIndex((r) => al.includes(r));
		const ib = exactB !== -1 ? exactB : ROUND_ORDER.findIndex((r) => bl.includes(r));
		if (ia !== -1 && ib !== -1) return ia - ib;
		if (ia !== -1) return -1;
		if (ib !== -1) return 1;
		return a.localeCompare(b);
	}

	function isPreliminaryRound(round: string): boolean {
		const lower = round.toLowerCase();
		return (
			lower.includes('qualifier') || lower.includes('play-off') || lower.includes('group stage')
		);
	}

	interface RoundColumn {
		round: string;
		matches: TournamentMatch[];
	}

	function groupByRound(list: TournamentMatch[]): RoundColumn[] {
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

	let preliminaryRounds = $derived(
		groupByRound(filteredMatches.filter((m) => isPreliminaryRound(m.round)))
	);

	function alignBracketColumns(cols: RoundColumn[]): RoundColumn[] {
		const result = cols.map((c) => ({ round: c.round, matches: [...c.matches] }));
		const getWinner = (m: TournamentMatch): string | null => {
			const w = getMatchWinner(m);
			if (w === 'A') return m.teamA.trim().toLowerCase();
			if (w === 'B') return m.teamB.trim().toLowerCase();
			return null;
		};

		for (let i = result.length - 2; i >= 0; i--) {
			const curr = result[i].matches;
			const next = result[i + 1].matches;
			if (curr.length !== next.length * 2) continue;

			const used = new SvelteSet<number>();
			const ordered: Array<TournamentMatch | null> = Array.from(
				{ length: curr.length },
				() => null
			);

			const findFeeder = (targetTeam: string): number => {
				for (let idx = 0; idx < curr.length; idx++) {
					if (used.has(idx)) continue;
					const win = getWinner(curr[idx]);
					if (win) {
						if (win === targetTeam) return idx;
					} else if (
						curr[idx].teamA.trim().toLowerCase() === targetTeam ||
						curr[idx].teamB.trim().toLowerCase() === targetTeam
					) {
						return idx;
					}
				}
				return -1;
			};

			for (let k = 0; k < next.length; k++) {
				const idxA = findFeeder(next[k].teamA.trim().toLowerCase());
				if (idxA !== -1) {
					ordered[2 * k] = curr[idxA];
					used.add(idxA);
				}
				const idxB = findFeeder(next[k].teamB.trim().toLowerCase());
				if (idxB !== -1) {
					ordered[2 * k + 1] = curr[idxB];
					used.add(idxB);
				}
			}

			let fallbackCursor = 0;
			for (let slot = 0; slot < ordered.length; slot++) {
				if (ordered[slot] !== null) continue;
				while (used.has(fallbackCursor) && fallbackCursor < curr.length) {
					fallbackCursor++;
				}
				if (fallbackCursor < curr.length) {
					ordered[slot] = curr[fallbackCursor];
					used.add(fallbackCursor);
				}
			}

			result[i].matches = ordered.filter((m): m is TournamentMatch => m !== null);
		}

		return result;
	}

	let upperAndGrandFinalRounds = $derived.by(() => {
		const upper = groupByRound(
			filteredMatches.filter(
				(m) =>
					(!m.bracket || m.bracket === 'upper' || m.bracket === 'group') &&
					!isPreliminaryRound(m.round)
			)
		);
		const gf = groupByRound(filteredMatches.filter((m) => m.bracket === 'grand_finals'));
		return alignBracketColumns([...upper, ...gf]);
	});

	let lowerRounds = $derived(
		alignBracketColumns(
			groupByRound(
				filteredMatches.filter((m) => m.bracket === 'lower' && !isPreliminaryRound(m.round))
			)
		)
	);

	// Track active round index per bracket section for Google-style mobile tabs + swipe
	const indexOfRound = (columns: RoundColumn[]) =>
		columns.findIndex((c) => round && roundSlug(c.round) === round);
	let upperActiveIdx = $state(untrack(() => Math.max(0, indexOfRound(upperAndGrandFinalRounds))));
	let lowerActiveIdx = $state(untrack(() => Math.max(0, indexOfRound(lowerRounds))));
	let upperTrackEl = $state<HTMLElement | null>(null);
	let lowerTrackEl = $state<HTMLElement | null>(null);

	$effect(() => {
		if (upperActiveIdx >= upperAndGrandFinalRounds.length) {
			upperActiveIdx = Math.max(0, upperAndGrandFinalRounds.length - 1);
		}
	});

	$effect(() => {
		if (lowerActiveIdx >= lowerRounds.length) {
			lowerActiveIdx = Math.max(0, lowerRounds.length - 1);
		}
	});

	function scrollToRound(track: HTMLElement | null, idx: number, isUpper: boolean): void {
		if (isUpper) upperActiveIdx = idx;
		else lowerActiveIdx = idx;

		if (!track) return;
		const col = track.querySelector<HTMLElement>(`[data-round-col="${idx}"]`);
		if (col) {
			track.scrollTo({ left: col.offsetLeft, behavior: 'smooth' });
		}
	}

	function handleTrackScroll(track: HTMLElement | null, colCount: number, isUpper: boolean): void {
		if (!track || colCount <= 1) return;
		const cols = track.querySelectorAll<HTMLElement>('[data-round-col]');
		let bestIdx = 0;
		let bestDist = Infinity;
		const scrollLeft = track.scrollLeft;

		cols.forEach((col, i) => {
			const dist = Math.abs(col.offsetLeft - scrollLeft);
			if (dist < bestDist) {
				bestDist = dist;
				bestIdx = i;
			}
		});

		if (isUpper) upperActiveIdx = bestIdx;
		else lowerActiveIdx = bestIdx;
	}

	let settleTimer: ReturnType<typeof setTimeout> | undefined;
	let reportedRound: string | null = null;
	onDestroy(() => clearTimeout(settleTimer));

	function reportRoundWhenSettled(columns: RoundColumn[], isUpper: boolean): void {
		clearTimeout(settleTimer);
		settleTimer = setTimeout(() => {
			const active = columns[isUpper ? upperActiveIdx : lowerActiveIdx];
			const slug = active ? roundSlug(active.round) : null;
			if (!slug || slug === round) return;
			reportedRound = slug;
			onRoundChange(slug);
		}, 200);
	}

	function selectMatch(match: TournamentMatch): void {
		clearTimeout(settleTimer);
		onSelectMatch(match);
	}

	/** Bring the round from the URL into view, unless it came from the user's own swipe. */
	function showRound(columns: () => RoundColumn[], isUpper: boolean) {
		return (track: HTMLElement) => {
			if (!round || round === reportedRound) return;
			const idx = untrack(() => indexOfRound(columns()));
			const col = track.querySelector<HTMLElement>(`[data-round-col="${idx}"]`);
			if (!col) return;
			if (isUpper) upperActiveIdx = idx;
			else lowerActiveIdx = idx;
			track.scrollTo({ left: col.offsetLeft - track.offsetLeft, behavior: 'instant' });
		};
	}

	function buildConnectorPaths(leftCount: number, rightCount: number): string[] {
		if (leftCount <= 0 || rightCount <= 0) return [];
		const paths: string[] = [];

		if (leftCount === rightCount * 2) {
			// Standard 2:1 elimination bracket merge
			for (let k = 0; k < rightCount; k++) {
				const y1 = ((2 * k + 0.5) / leftCount) * 1000;
				const y2 = ((2 * k + 1.5) / leftCount) * 1000;
				const yMid = ((k + 0.5) / rightCount) * 1000;
				paths.push(`M 0 ${y1} H 16 V ${y2} H 0 M 16 ${yMid} H 32`);
			}
			return paths;
		}

		// General 1:1 or N:M progression
		for (let i = 0; i < leftCount; i++) {
			const yFrom = ((i + 0.5) / leftCount) * 1000;
			const targetIdx = Math.min(rightCount - 1, Math.floor((i * rightCount) / leftCount));
			const yTo = ((targetIdx + 0.5) / rightCount) * 1000;
			paths.push(`M 0 ${yFrom} H 16 V ${yTo} H 32`);
		}
		return paths;
	}

	function shortRoundLabel(round: string): string {
		return round
			.replace(/^Losers\s+/i, 'L. ')
			.replace(/Quarterfinals/i, 'Quarter Finals')
			.replace(/Semifinals/i, 'Semi Finals');
	}
</script>

{#snippet matchCard(m: TournamentMatch)}
	{@const matchWinner = getMatchWinner(m)}
	{@const aWon = matchWinner === 'A'}
	{@const bWon = matchWinner === 'B'}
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
		onclick={() => selectMatch(m)}
		class="w-full text-left bg-[#1C1C21] hover:bg-[#25252D] border border-[#34343D] hover:border-pink-500/60 rounded-xl overflow-hidden transition-colors cursor-pointer shadow-sm"
	>
		<div
			class="px-2.5 py-1 bg-[#16161B] border-b border-[#2D2D35] flex items-center justify-between text-[11px] text-gray-400"
		>
			<span class="font-bold text-pink-300 truncate">{m.id ?? m.round}</span>
			<span class="flex items-center gap-1.5 shrink-0">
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
				{#if m.date}
					<span>{m.date}</span>
				{/if}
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
					{#each resolveTeamCountryDisplay(playersA, m.countryA).codes as code (code)}
						<span class="fi fi-{code.toLowerCase()} rounded-xs shrink-0"></span>
					{/each}
					<span class="truncate {aWon ? 'font-bold text-white' : 'text-gray-300'}">{m.teamA}</span>
				</span>
				<span class="flex items-center gap-1 shrink-0">
					<span
						class="font-extrabold px-1.5 py-0.5 rounded {aWon
							? 'text-amber-300 bg-amber-500/15'
							: 'text-gray-400'}"
					>
						{m.scoreA}
					</span>
					{#if aWon}
						<span class="text-[9px] text-amber-300 leading-none" aria-hidden="true">◀</span>
					{/if}
				</span>
			</div>

			<div
				class="px-2.5 py-1.5 flex items-center justify-between gap-2 {bWon ? 'bg-amber-500/5' : ''}"
			>
				<span class="flex items-center gap-1.5 min-w-0">
					{#if playersB.length > 0}
						<TeamAvatar players={playersB} teamName={m.teamB} size="xs" highlight={bWon} />
					{/if}
					{#each resolveTeamCountryDisplay(playersB, m.countryB).codes as code (code)}
						<span class="fi fi-{code.toLowerCase()} rounded-xs shrink-0"></span>
					{/each}
					<span class="truncate {bWon ? 'font-bold text-white' : 'text-gray-300'}">{m.teamB}</span>
				</span>
				<span class="flex items-center gap-1 shrink-0">
					<span
						class="font-extrabold px-1.5 py-0.5 rounded {bWon
							? 'text-amber-300 bg-amber-500/15'
							: 'text-gray-400'}"
					>
						{m.scoreB}
					</span>
					{#if bWon}
						<span class="text-[9px] text-amber-300 leading-none" aria-hidden="true">◀</span>
					{/if}
				</span>
			</div>
		</div>
	</button>
{/snippet}

{#snippet bracketTree(title: string, columns: RoundColumn[], accentClass: string, isUpper: boolean)}
	{#if columns.length > 0}
		{@const activeIdx = isUpper ? upperActiveIdx : lowerActiveIdx}
		{@const maxCount = Math.max(1, ...columns.map((c) => c.matches.length))}
		{@const desktopHeight = Math.max(220, maxCount * 112)}
		{@const activeCount = columns[activeIdx]?.matches.length ?? 1}
		{@const nextCount = columns[activeIdx + 1]?.matches.length ?? 1}
		{@const mobileHeight = Math.max(180, Math.max(activeCount, nextCount) * 110)}

		<div class="bg-[#24242A] border border-[#383842] rounded-2xl p-4">
			<div class="flex items-center justify-between gap-3 mb-3">
				<h3 class="text-sm font-extrabold uppercase tracking-wider {accentClass}">{title}</h3>
				{#if columns.length > 1}
					<div class="flex tablet-sm:hidden items-center gap-1">
						<button
							type="button"
							disabled={activeIdx <= 0}
							onclick={() =>
								scrollToRound(
									isUpper ? upperTrackEl : lowerTrackEl,
									Math.max(0, activeIdx - 1),
									isUpper
								)}
							aria-label="Previous round"
							class="p-1 rounded-lg bg-[#18181D] border border-[#32323A] text-gray-300 disabled:opacity-35 cursor-pointer disabled:cursor-default"
						>
							<ChevronLeftIcon size={14} />
						</button>
						<button
							type="button"
							disabled={activeIdx >= columns.length - 1}
							onclick={() =>
								scrollToRound(
									isUpper ? upperTrackEl : lowerTrackEl,
									Math.min(columns.length - 1, activeIdx + 1),
									isUpper
								)}
							aria-label="Next round"
							class="p-1 rounded-lg bg-[#18181D] border border-[#32323A] text-gray-300 disabled:opacity-35 cursor-pointer disabled:cursor-default"
						>
							<ChevronRightIcon size={14} />
						</button>
					</div>
				{/if}
			</div>

			<!-- Google-style mobile round tabs -->
			{#if columns.length > 1}
				<div
					class="flex tablet-sm:hidden items-center gap-1 overflow-x-auto pb-2 mb-3 border-b border-white/10 no-scrollbar"
					role="tablist"
					aria-label="{title} rounds"
				>
					{#each columns as col, idx (col.round)}
						<button
							type="button"
							role="tab"
							aria-selected={activeIdx === idx}
							onclick={() => scrollToRound(isUpper ? upperTrackEl : lowerTrackEl, idx, isUpper)}
							class="px-3 py-1.5 text-xs font-semibold whitespace-nowrap border-b-2 transition-colors cursor-pointer {activeIdx ===
							idx
								? 'border-pink-500 text-white'
								: 'border-transparent text-gray-400 hover:text-gray-200'}"
						>
							{shortRoundLabel(col.round)}
						</button>
					{/each}
				</div>
			{/if}

			<!-- Mobile: swipeable horizontal scroll-snap bracket (active round + next round peek with connectors) -->
			<div
				bind:this={
					() => (isUpper ? upperTrackEl : lowerTrackEl),
					(el) => {
						if (isUpper) upperTrackEl = el;
						else lowerTrackEl = el;
					}
				}
				{@attach showRound(() => columns, isUpper)}
				onscroll={(e) => {
					handleTrackScroll(e.currentTarget, columns.length, isUpper);
					reportRoundWhenSettled(columns, isUpper);
				}}
				class="flex tablet-sm:hidden overflow-x-auto snap-x snap-mandatory pb-2 scroll-smooth"
			>
				{#each columns as col, idx (col.round)}
					<div
						data-round-col={idx}
						class="w-[78%] phone-lg:w-[68%] shrink-0 snap-start flex flex-col"
					>
						<div
							class="flex-1 flex flex-col justify-around gap-2"
							style="min-height: {mobileHeight}px;"
						>
							{#each col.matches as m, mIdx (`mob-${col.round}-${m.id ?? mIdx}-${m.teamA}-${m.teamB}`)}
								{@render matchCard(m)}
							{/each}
						</div>
					</div>

					{#if idx < columns.length - 1}
						{@const nextCol = columns[idx + 1]}
						{@const paths = buildConnectorPaths(col.matches.length, nextCol.matches.length)}
						<div class="w-7 shrink-0 flex items-stretch" style="min-height: {mobileHeight}px;">
							<svg
								class="w-full h-full overflow-visible"
								viewBox="0 0 32 1000"
								preserveAspectRatio="none"
								aria-hidden="true"
							>
								{#each paths as d, pIdx (pIdx)}
									<path
										{d}
										fill="none"
										stroke="#4B5563"
										stroke-width="1.75"
										vector-effect="non-scaling-stroke"
									/>
								{/each}
							</svg>
						</div>
					{/if}
				{/each}
			</div>

			<!-- Desktop: full multi-round bracket tree with SVG connectors -->
			<div
				{@attach showRound(() => columns, isUpper)}
				class="hidden tablet-sm:flex overflow-x-auto pb-2"
			>
				{#each columns as col, idx (col.round)}
					<div data-round-col={idx} class="w-60 shrink-0 flex flex-col">
						<div
							class="px-3 py-1.5 mb-3 rounded-lg bg-[#18181D] border border-[#32323A] text-xs font-bold text-white flex items-center justify-between"
						>
							<span class="truncate">{col.round}</span>
							<span class="text-gray-400 shrink-0 ml-2">{col.matches.length}</span>
						</div>
						<div
							class="flex-1 flex flex-col justify-around gap-2"
							style="min-height: {desktopHeight}px;"
						>
							{#each col.matches as m, mIdx (`desk-${col.round}-${m.id ?? mIdx}-${m.teamA}-${m.teamB}`)}
								{@render matchCard(m)}
							{/each}
						</div>
					</div>

					{#if idx < columns.length - 1}
						{@const nextCol = columns[idx + 1]}
						{@const paths = buildConnectorPaths(col.matches.length, nextCol.matches.length)}
						<div class="w-8 shrink-0 flex flex-col">
							<div class="h-[34px] mb-3"></div>
							<div class="flex-1" style="min-height: {desktopHeight}px;">
								<svg
									class="w-full h-full overflow-visible"
									viewBox="0 0 32 1000"
									preserveAspectRatio="none"
									aria-hidden="true"
								>
									{#each paths as d, pIdx (pIdx)}
										<path
											{d}
											fill="none"
											stroke="#4B5563"
											stroke-width="1.75"
											vector-effect="non-scaling-stroke"
										/>
									{/each}
								</svg>
							</div>
						</div>
					{/if}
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
			<!-- eslint-disable svelte/no-navigation-without-resolve -->
			<a
				href={bracketHref}
				aria-current={viewMode === 'bracket' ? 'true' : undefined}
				data-sveltekit-reset="false"
				class="px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition-colors {viewMode ===
				'bracket'
					? 'bg-pink-600 text-white'
					: 'bg-[#1D1D1D] text-gray-300 hover:bg-[#333333]'}"
			>
				<LayoutGridIcon size={14} />
				Interactive Bracket
			</a>
			<a
				href={listHref}
				aria-current={viewMode === 'list' ? 'true' : undefined}
				data-sveltekit-reset="false"
				class="px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition-colors {viewMode ===
				'list'
					? 'bg-pink-600 text-white'
					: 'bg-[#1D1D1D] text-gray-300 hover:bg-[#333333]'}"
			>
				<ListIcon size={14} />
				Match List
			</a>
			<!-- eslint-enable svelte/no-navigation-without-resolve -->
		</div>
	</div>

	{#if filteredMatches.length === 0}
		<div
			class="bg-[#2A2A2A] border border-[#3C3C3C] rounded-2xl py-12 text-center text-sm text-gray-400"
		>
			No matching matches found.
		</div>
	{:else if viewMode === 'bracket'}
		{@render bracketTree('Upper Bracket & Finals', upperAndGrandFinalRounds, 'text-sky-300', true)}
		{@render bracketTree('Lower Bracket', lowerRounds, 'text-rose-300', false)}

		{#if preliminaryRounds.length > 0}
			<div class="bg-[#24242A] border border-[#383842] rounded-2xl p-4">
				<h3 class="text-sm font-extrabold uppercase tracking-wider mb-3 text-purple-300">
					Play-Off / Preliminary Stages
				</h3>
				<div class="flex flex-col gap-4">
					{#each preliminaryRounds as col (col.round)}
						<div>
							<div
								class="px-3 py-1.5 mb-2.5 rounded-lg bg-[#18181D] border border-[#32323A] text-xs font-bold text-white flex items-center justify-between"
							>
								<span>{col.round}</span>
								<span class="text-gray-400">{col.matches.length}</span>
							</div>
							<div class="grid grid-cols-1 phone-lg:grid-cols-2 tablet-lg:grid-cols-4 gap-2.5">
								{#each col.matches as m, idx (`pre-${col.round}-${m.id ?? idx}-${m.teamA}-${m.teamB}`)}
									{@render matchCard(m)}
								{/each}
							</div>
						</div>
					{/each}
				</div>
			</div>
		{/if}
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
								onclick={() => selectMatch(m)}
								class="border-b border-gray-800 hover:bg-[#333333] cursor-pointer transition-colors"
							>
								<td class="px-4 py-3 font-bold text-pink-300 whitespace-nowrap">
									<!-- The row click is a mouse convenience; this button is what keyboards and screen readers use -->
									<button
										type="button"
										onclick={(e) => {
											e.stopPropagation();
											selectMatch(m);
										}}
										aria-label="View match {m.id ?? m.round}: {m.teamA} vs {m.teamB}"
										class="font-bold cursor-pointer hover:underline"
									>
										{m.id ?? '—'}
									</button>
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
									class="px-4 py-3 text-right font-semibold {getMatchWinner(m) === 'A'
										? 'text-amber-300'
										: 'text-white'}"
								>
									{m.teamA}
								</td>
								<td class="px-4 py-3 text-center font-black whitespace-nowrap">
									{m.scoreA} - {m.scoreB}
								</td>
								<td
									class="px-4 py-3 text-left font-semibold {getMatchWinner(m) === 'B'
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
