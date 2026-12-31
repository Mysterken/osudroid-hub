<script lang="ts">
	import MatchCard from '#lib/components/tournaments/MatchCard.svelte';
	import TabSearch from '#lib/components/tournaments/TabSearch.svelte';
	import type { TournamentMatch } from '#lib/models/tournament.ts';
	import { m as msg } from '#lib/paraglide/messages.js';
	import { isScheduled, matchStart } from '#lib/utils/matchTime.ts';
	import { getMatchWinner } from '#lib/utils/tournamentFlags.ts';
	import { sortRoundNames } from '#lib/utils/tournamentRounds.ts';
	import { roundSlug } from '#lib/utils/tournamentUrl.ts';
	import { ListIcon, NetworkIcon } from '@lucide/svelte';
	import { onDestroy, onMount, untrack } from 'svelte';
	import { SvelteMap, SvelteSet } from 'svelte/reactivity';

	/** Slug of all rounds together, in the list. */
	const ALL = 'all';

	let {
		matches = [],
		uidAliases = {},
		viewMode = 'bracket',
		round = null,
		currentRound,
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
		/** Name of the round being played, which the list starts with. */
		currentRound?: string;
		bracketHref: string;
		listHref: string;
		onSelectMatch: (match: TournamentMatch) => void;
		/** Called with a round slug once another round is chosen, or a swipe settles on it. */
		onRoundChange: (round: string) => void;
	} = $props();

	let search = $state('');
	const query = $derived(search.trim());

	// Times are written in the visitor's zone, which the server does not know
	let now = $state<number>();
	onMount(() => {
		now = Date.now();
	});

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
				// An open slot says nothing about which match leads to it
				if (targetTeam === 'tbd') return -1;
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

	type Part = 'winners' | 'losers' | 'preliminary';
	const partOf = (match: TournamentMatch): Part => {
		if (match.bracket === 'grand_finals') return 'winners';
		if (isPreliminaryRound(match.round)) return 'preliminary';
		return match.bracket === 'lower' ? 'losers' : 'winners';
	};

	/** The grand finals follow the winners rounds, whatever their name sorts like. */
	const columnsOf = (list: TournamentMatch[]): RoundColumn[] =>
		alignBracketColumns([
			...groupByRound(list.filter((match) => match.bracket !== 'grand_finals')),
			...groupByRound(list.filter((match) => match.bracket === 'grand_finals'))
		]);

	const parts = $derived(
		(['winners', 'losers', 'preliminary'] as const)
			.map((part) => {
				const columns = columnsOf(filteredMatches.filter((match) => partOf(match) === part));
				return { part, columns, label: labelOf(part, columns) };
			})
			.filter(({ columns }) => columns.length > 0)
	);

	function labelOf(part: Part, columns: RoundColumn[]): string {
		if (part === 'winners') return msg.bracket_winners();
		// A single match for the 3rd place is no losers bracket
		if (columns.length === 1) return columns[0].round;
		return part === 'losers' ? msg.bracket_losers() : msg.bracket_preliminary();
	}

	/** Which part of the bracket is shown: the one of the round in the URL, else the winners. */
	let chosenPart = $derived.by<Part>(() => {
		const linked = round && matches.find((match) => roundSlug(match.round) === round);
		return linked ? partOf(linked) : 'winners';
	});
	const shownPart = $derived(parts.find(({ part }) => part === chosenPart) ?? parts[0]);
	const columns = $derived(shownPart?.columns ?? []);

	function choosePart(part: Part, first: RoundColumn): void {
		chosenPart = part;
		activeIdx = 0;
		onRoundChange(roundSlug(first.round));
	}

	// The round in view on a phone, where the bracket is swiped round by round
	const indexOfRound = (list: RoundColumn[]) =>
		list.findIndex((c) => round && roundSlug(c.round) === round);
	let activeIdx = $state(untrack(() => Math.max(0, indexOfRound(columns))));
	let trackEl = $state<HTMLElement | null>(null);

	$effect(() => {
		if (activeIdx >= columns.length) activeIdx = Math.max(0, columns.length - 1);
	});

	/** Phones snap from round to round (see the track's classes); the full tree scrolls freely. */
	const isSwipeable = (track: HTMLElement) => getComputedStyle(track).scrollSnapType !== 'none';
	const columnLeft = (track: HTMLElement, col: HTMLElement) => col.offsetLeft - track.offsetLeft;

	function scrollToRound(idx: number): void {
		activeIdx = idx;
		const col = trackEl?.querySelector<HTMLElement>(`[data-round-col="${idx}"]`);
		if (trackEl && col) {
			trackEl.scrollTo({ left: columnLeft(trackEl, col), behavior: 'smooth' });
		}
	}

	function handleTrackScroll(track: HTMLElement): void {
		if (columns.length <= 1) return;
		let bestDist = Infinity;
		track.querySelectorAll<HTMLElement>('[data-round-col]').forEach((col, i) => {
			const dist = Math.abs(columnLeft(track, col) - track.scrollLeft);
			if (dist < bestDist) {
				bestDist = dist;
				activeIdx = i;
			}
		});
	}

	let settleTimer: ReturnType<typeof setTimeout> | undefined;
	let reportedRound: string | null = null;
	onDestroy(() => clearTimeout(settleTimer));

	function reportRoundWhenSettled(): void {
		clearTimeout(settleTimer);
		settleTimer = setTimeout(() => {
			const active = columns[activeIdx];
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
	function showRound(track: HTMLElement) {
		if (!round || round === reportedRound) return;
		const idx = untrack(() => indexOfRound(columns));
		const col = track.querySelector<HTMLElement>(`[data-round-col="${idx}"]`);
		if (!col) return;
		activeIdx = idx;
		track.scrollTo({ left: columnLeft(track, col), behavior: 'instant' });
	}

	/** Rounds of the list, the last one played first. */
	const listRounds = $derived(groupByRound(matches).toReversed());
	const listRound = $derived.by(() => {
		if (query || round === ALL) return undefined;
		const named = (slug?: string | null) =>
			listRounds.find((column) => slug && roundSlug(column.round) === slug);
		return named(round) ?? named(currentRound && roundSlug(currentRound));
	});

	/** Matches to come first, by time; then those without a time, and those already played. */
	const listGroups = $derived.by(() => {
		if (!listRound) {
			return groupByRound(filteredMatches)
				.toReversed()
				.map(({ round: title, matches }) => ({ title, matches }));
		}
		const time = now ?? Date.now();
		const coming = listRound.matches
			.filter((match) => isScheduled(match, time))
			.sort((a, b) => matchStart(a)! - matchStart(b)!);
		const isPlayed = (match: TournamentMatch) =>
			Boolean(getMatchWinner(match)) || (match.resultType ?? 'normal') !== 'normal';
		const rest = listRound.matches.filter((match) => !coming.includes(match));
		const groups = [
			{ title: msg.matches_coming_up(), matches: coming },
			{ title: msg.matches_open(), matches: rest.filter((match) => !isPlayed(match)) },
			{ title: msg.matches_finished(), matches: rest.filter(isPlayed) }
		].filter((group) => group.matches.length > 0);
		return groups.length > 1 ? groups : groups.map((group) => ({ ...group, title: '' }));
	});

	const CHIP =
		'flex min-h-9 shrink-0 cursor-pointer items-center justify-center rounded-[10px] border px-3 text-[13px] font-semibold whitespace-nowrap tablet-sm:px-3.5 tablet-sm:text-sm';
	const chipState = (active: boolean) =>
		active
			? 'border-transparent bg-[#E5E5E5] text-black'
			: 'border-[#3C3C3C] bg-[#2A2A2A] text-gray-200 hover:border-[#5A5A5A]';

	function buildConnectorPaths(leftCount: number, rightCount: number): string[] {
		if (leftCount <= 0 || rightCount <= 0) return [];
		const paths: string[] = [];

		if (leftCount === rightCount * 2) {
			// Standard 2:1 elimination bracket merge
			for (let k = 0; k < rightCount; k++) {
				const y1 = ((2 * k + 0.5) / leftCount) * 1000;
				const y2 = ((2 * k + 1.5) / leftCount) * 1000;
				const yMid = ((k + 0.5) / rightCount) * 1000;
				paths.push(`M 0 ${y1} H 20 V ${y2} H 0 M 20 ${yMid} H 40`);
			}
			return paths;
		}

		// General 1:1 or N:M progression
		for (let i = 0; i < leftCount; i++) {
			const yFrom = ((i + 0.5) / leftCount) * 1000;
			const targetIdx = Math.min(rightCount - 1, Math.floor((i * rightCount) / leftCount));
			const yTo = ((targetIdx + 0.5) / rightCount) * 1000;
			paths.push(`M 0 ${yFrom} H 20 V ${yTo} H 40`);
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

{#snippet viewLink(href: string, label: string, active: boolean, Icon: typeof ListIcon)}
	<a
		{href}
		aria-current={active ? 'true' : undefined}
		aria-label={label}
		title={label}
		data-sveltekit-reset="false"
		class="grid h-8.5 w-10 place-items-center rounded-lg tablet-sm:h-7.5 {active
			? 'bg-[#E5E5E5] text-black'
			: 'text-gray-300 hover:text-white'}"
	>
		<Icon size={18} />
	</a>
{/snippet}

<TabSearch
	bind:value={search}
	label={msg.matches_search_label()}
	placeholder={msg.matches_search_placeholder()}
>
	<div class="flex shrink-0 rounded-[10px] border border-[#3C3C3C] bg-[#2A2A2A] p-0.5">
		{@render viewLink(listHref, msg.matches_view_list(), viewMode === 'list', ListIcon)}
		{@render viewLink(bracketHref, msg.matches_view_bracket(), viewMode === 'bracket', NetworkIcon)}
	</div>
</TabSearch>

{#if filteredMatches.length === 0}
	<p
		class="rounded-xl border border-[#3C3C3C] bg-[#2A2A2A] px-4 py-10 text-center text-sm text-gray-300"
	>
		{msg.matches_empty()}
	</p>
{:else if viewMode === 'bracket'}
	{#if parts.length > 1}
		<div class="flex gap-2" role="group" aria-label={msg.bracket()}>
			{#each parts as { part, label, columns: partColumns } (part)}
				<button
					type="button"
					aria-pressed={shownPart?.part === part}
					onclick={() => choosePart(part, partColumns[0])}
					class="{CHIP} max-tablet-sm:grow {chipState(shownPart?.part === part)}"
				>
					{label}
				</button>
			{/each}
		</div>
	{/if}

	{#if shownPart?.part === 'preliminary'}
		{#each columns as column (column.round)}
			<section class="flex flex-col gap-2.5">
				{#if columns.length > 1}{@render roundTitle(column)}{/if}
				<div class="grid gap-3 phone-lg:grid-cols-2 tablet-sm:grid-cols-3 desktop-sm:grid-cols-4">
					{#each column.matches as match, i (i)}
						<MatchCard {match} {now} onselect={() => selectMatch(match)} />
					{/each}
				</div>
			</section>
		{/each}
	{:else if shownPart}
		{const maxCount = $derived(Math.max(1, ...columns.map((c) => c.matches.length)))}
		{const phoneCount = $derived(
			Math.max(columns[activeIdx]?.matches.length ?? 1, columns[activeIdx + 1]?.matches.length ?? 1)
		)}
		{#if columns.length > 1}
			<!-- The rounds of a phone: a tap or a swipe goes from one to another -->
			<div
				class="no-scrollbar -mt-1 flex gap-5 overflow-x-auto border-b border-[#3C3C3C] tablet-sm:hidden"
				role="group"
				aria-label={msg.bracket_rounds({ title: shownPart.label })}
			>
				{#each columns as column, i (column.round)}
					<button
						type="button"
						aria-current={activeIdx === i ? 'true' : undefined}
						onclick={() => scrollToRound(i)}
						{@attach (tab) => {
							if (activeIdx !== i || !tab.parentElement) return;
							const left = tab.offsetLeft - tab.parentElement.offsetLeft - 12;
							tab.parentElement.scrollTo({ left, behavior: 'smooth' });
						}}
						class="min-h-9.5 shrink-0 cursor-pointer border-b-2 text-[13px] font-semibold whitespace-nowrap {activeIdx ===
						i
							? 'border-pink-600 text-white'
							: 'border-transparent text-gray-300'}"
					>
						{shortRoundLabel(column.round)}
					</button>
				{/each}
			</div>
		{/if}

		<!-- One track for every screen: a swipeable round-by-round view on phones, the full tree from tablets up -->
		<!-- The padding below holds the lowered lines (translate-y-2.5): any overflow adds a vertical scrollbar -->
		{#key shownPart.part}
			<div
				bind:this={trackEl}
				{@attach showRound}
				onscroll={(e) => {
					if (!isSwipeable(e.currentTarget)) return;
					handleTrackScroll(e.currentTarget);
					reportRoundWhenSettled();
				}}
				style="--phone-height: {phoneCount * 104}px; --tree-height: {maxCount * 96}px;"
				class="flex snap-x snap-mandatory overflow-x-auto scroll-smooth pb-3 tablet-sm:snap-none tablet-sm:scroll-auto"
			>
				{#each columns as column, idx (column.round)}
					<div
						data-round-col={idx}
						role="group"
						aria-label={column.round}
						class="flex w-[82%] shrink-0 snap-start flex-col phone-lg:w-[68%] tablet-sm:w-62"
					>
						<div class="mb-2 hidden tablet-sm:block">{@render roundTitle(column)}</div>
						<div
							class="flex min-h-(--phone-height) grow flex-col justify-around gap-2 tablet-sm:min-h-(--tree-height)"
						>
							{#each column.matches as match, i (i)}
								<MatchCard {match} {now} onselect={() => selectMatch(match)} />
							{/each}
						</div>
					</div>

					{#if idx < columns.length - 1}
						<div class="flex w-7 shrink-0 flex-col tablet-sm:w-10">
							<div class="mb-2 hidden h-6 tablet-sm:block"></div>
							<!-- Lowered by half the line above each card, to meet the middle of the card -->
							<svg
								class="min-h-(--phone-height) w-full grow translate-y-2.5 overflow-visible tablet-sm:min-h-(--tree-height)"
								viewBox="0 0 40 1000"
								preserveAspectRatio="none"
								aria-hidden="true"
							>
								{#each buildConnectorPaths(column.matches.length, columns[idx + 1].matches.length) as d, i (i)}
									<path
										{d}
										fill="none"
										stroke="#6B6B6B"
										stroke-width="1"
										vector-effect="non-scaling-stroke"
									/>
								{/each}
							</svg>
						</div>
					{/if}
				{/each}
			</div>
		{/key}
	{/if}
{:else}
	{#if !query && listRounds.length > 1}
		<div
			class="no-scrollbar -mx-3 flex gap-2 overflow-x-auto px-3 tablet-sm:mx-0 tablet-sm:flex-wrap tablet-sm:px-0"
			role="group"
			aria-label={msg.round()}
		>
			{#each [undefined, ...listRounds] as column (column?.round ?? ALL)}
				<button
					type="button"
					aria-pressed={listRound?.round === column?.round}
					onclick={() => onRoundChange(column ? roundSlug(column.round) : ALL)}
					{@attach (chip) => {
						const row = chip.parentElement;
						if (row && listRound?.round === column?.round) {
							row.scrollLeft = chip.offsetLeft - row.offsetLeft - 12;
						}
					}}
					class="{CHIP} {chipState(listRound?.round === column?.round)}"
				>
					{column?.round ?? msg.all_rounds()}
				</button>
			{/each}
		</div>
	{/if}
	{#each listGroups as group (group.title)}
		<section class="flex flex-col gap-2 tablet-sm:gap-3">
			{#if group.title}
				<h2 class="text-[13px] font-semibold text-gray-300 tablet-sm:text-[15px]">{group.title}</h2>
			{/if}
			<ul class="grid gap-2 tablet-sm:grid-cols-2 tablet-sm:gap-3 desktop-sm:grid-cols-3">
				{#each group.matches as match, i (i)}
					<li><MatchCard {match} {now} boxed onselect={() => selectMatch(match)} /></li>
				{/each}
			</ul>
		</section>
	{/each}
{/if}

{#snippet roundTitle({ round: name, matches: list }: RoundColumn)}
	<h2 class="h-6 text-[15px] font-semibold text-gray-200">
		{name} <span class="ml-0.5 text-[13px] font-normal text-gray-400">{list.length}</span>
	</h2>
{/snippet}
