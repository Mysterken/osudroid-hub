<script lang="ts">
	import { page } from '$app/state';
	import ContentLayout from '#lib/components/layouts/ContentLayout.svelte';
	import Seo from '#lib/components/layouts/Seo.svelte';
	import HallOfFame from '#lib/components/tournaments/HallOfFame.svelte';
	import TournamentCard from '#lib/components/tournaments/TournamentCard.svelte';
	import Segmented from '#lib/components/ui/Segmented.svelte';
	import SelectBox from '#lib/components/ui/SelectBox.svelte';
	import type { HallOfFameEntry, TournamentSummary } from '#lib/models/tournament.ts';
	import { m } from '#lib/paraglide/messages.js';
	import { byNewestEvent } from '#lib/utils/eventDate.ts';
	import { formatTournamentFormat } from '#lib/utils/tournamentLabels.ts';
	import { buildTournamentArchiveSeo } from '#lib/utils/tournamentSeo.ts';
	import { LoaderCircleIcon, SearchIcon, SlidersHorizontalIcon } from '@lucide/svelte';
	import { SvelteSet } from 'svelte/reactivity';
	import type { PageData } from './$types';

	/** How many cards a phone starts with. */
	const FIRST_CARDS = 5;

	let { data }: { data: PageData } = $props();

	let clientPayload = $state<{
		tournaments: TournamentSummary[];
		years: number[];
		formats: string[];
		hallOfFame: HallOfFameEntry[];
	} | null>(null);
	let isLoading = $state(false);
	let loadError = $state<string | null>(null);

	const tournaments = $derived(clientPayload?.tournaments ?? data.tournaments);
	const hallOfFame = $derived(clientPayload?.hallOfFame ?? data.hallOfFame);
	const years = $derived(clientPayload?.years ?? data.years);

	let activeCategory = $state<'official' | 'unofficial'>('official');
	let selectedYear = $state('all');
	let selectedFormat = $state('all');
	let searchText = $state('');
	// Only the formats of the category shown, so that no choice leads to an empty list
	const formats = $derived([
		...new Set(
			tournaments.filter((t) => (t.category ?? 'official') === activeCategory).map((t) => t.format)
		)
	]);

	function showCategory(category: 'official' | 'unofficial') {
		activeCategory = category;
		selectedFormat = 'all';
	}

	const SORTS = ['newest', 'oldest', 'participants', 'matches', 'maps'] as const;
	const SORT_LABELS: Record<(typeof SORTS)[number], () => string> = {
		newest: m.archive_sort_newest,
		oldest: m.archive_sort_oldest,
		participants: m.archive_sort_participants,
		matches: m.archive_sort_matches,
		maps: m.archive_sort_maps
	};
	let sortBy = $state<(typeof SORTS)[number]>('newest');
	let areFiltersOpen = $state(false);
	let isAllShown = $state(false);
	const filterCount = $derived(
		[selectedYear !== 'all', selectedFormat !== 'all', sortBy !== 'newest'].filter(Boolean).length
	);

	const officialCount = $derived(
		tournaments.filter((t) => (t.category ?? 'official') === 'official').length
	);
	const unofficialCount = $derived(tournaments.filter((t) => t.category === 'unofficial').length);

	let filteredTournaments = $derived.by(() => {
		const q = searchText.trim().toLowerCase();
		const filtered = tournaments.filter((t) => {
			if ((t.category ?? 'official') !== activeCategory) return false;
			if (selectedYear !== 'all' && String(t.year) !== selectedYear) return false;
			if (selectedFormat !== 'all' && t.format !== selectedFormat) return false;
			if (q) {
				const haystack = `${t.name} ${t.shortName} ${t.slug} ${t.year} ${t.format}`.toLowerCase();
				const podiumMatch = t.podium.some(
					(s) =>
						(s.teamName?.toLowerCase().includes(q) ?? false) ||
						s.players.some((p) => p.username.toLowerCase().includes(q))
				);
				const idx = t.searchIndex;
				const indexMatch = idx
					? idx.players.some((p) => p.toLowerCase().includes(q)) ||
						idx.teams.some((team) => team.toLowerCase().includes(q)) ||
						idx.staff.some((s) => s.toLowerCase().includes(q)) ||
						idx.maps.some((map) => map.toLowerCase().includes(q))
					: false;
				if (!haystack.includes(q) && !podiumMatch && !indexMatch) return false;
			}
			return true;
		});

		filtered.sort((a, b) => {
			const newest = byNewestEvent(a, b);
			if (sortBy === 'oldest') return -newest;
			if (sortBy === 'participants') return b.participantCount - a.participantCount || newest;
			if (sortBy === 'matches') return b.matchCount - a.matchCount || newest;
			if (sortBy === 'maps') return b.mappoolCount - a.mappoolCount || newest;
			return newest;
		});

		return filtered;
	});

	const isByDate = $derived(sortBy === 'newest' || sortBy === 'oldest');
	/** A search or a filter shows all it finds; a whole list starts short on a phone. */
	const isShortened = $derived(
		!isAllShown && !searchText.trim() && !filterCount && filteredTournaments.length > FIRST_CARDS
	);

	$effect(() => {
		if (data.tournaments.length > 0) return;

		let cancelled = false;
		isLoading = true;
		loadError = null;

		fetch('/api/tournaments')
			.then(async (res) => {
				if (!res.ok) throw new Error(`HTTP ${res.status}`);
				return (await res.json()) as {
					tournaments: TournamentSummary[];
					years: number[];
					formats: string[];
					hallOfFame?: HallOfFameEntry[];
				};
			})
			.then((payload) => {
				if (cancelled) return;
				clientPayload = {
					tournaments: payload.tournaments ?? [],
					years: payload.years ?? [],
					formats: payload.formats ?? [],
					hallOfFame: payload.hallOfFame ?? []
				};
			})
			.catch((err) => {
				if (cancelled) return;
				console.error('Failed to load tournaments:', err);
				loadError = m.archive_error();
			})
			.finally(() => {
				if (!cancelled) isLoading = false;
			});

		return () => {
			cancelled = true;
		};
	});

	const HIT_LABELS = {
		Player: m.archive_hit_player,
		Team: m.archive_hit_team,
		Staff: m.archive_hit_staff,
		Map: m.archive_hit_map
	};

	type SearchHit = { kind: keyof typeof HIT_LABELS; label: string; suffix: string };

	function collectMatchingPlayers(t: TournamentSummary, q: string): SvelteSet<string> {
		const matched = new SvelteSet<string>();
		for (const p of t.searchIndex?.players ?? []) {
			if (p.toLowerCase().includes(q)) matched.add(p);
		}
		for (const s of t.podium) {
			for (const p of s.players) {
				if (p.username.toLowerCase().includes(q)) matched.add(p.username);
			}
		}
		return matched;
	}

	function appendCategoryHits(
		hits: SearchHit[],
		items: Iterable<string>,
		q: string,
		kind: SearchHit['kind'],
		toSuffix: (item: string) => string
	): void {
		for (const item of items) {
			if (hits.length >= 3) break;
			if (item.toLowerCase().includes(q)) {
				hits.push({ kind, label: item, suffix: toSuffix(item) });
			}
		}
	}

	function getSearchHits(t: TournamentSummary, query: string): SearchHit[] {
		const q = query.trim().toLowerCase();
		if (!q) return [];
		const hits: SearchHit[] = [];
		const idx = t.searchIndex;

		appendCategoryHits(
			hits,
			collectMatchingPlayers(t, q),
			q,
			'Player',
			(p) => `#standings=${encodeURIComponent(p)}`
		);
		appendCategoryHits(
			hits,
			idx?.teams ?? [],
			q,
			'Team',
			(team) => `#standings=${encodeURIComponent(team)}`
		);
		appendCategoryHits(
			hits,
			idx?.staff ?? [],
			q,
			'Staff',
			(staffName) => `?tab=staff#staff=${encodeURIComponent(staffName)}`
		);
		appendCategoryHits(
			hits,
			idx?.maps ?? [],
			q,
			'Map',
			(mapLabel) => `?tab=mappools#mappools=${encodeURIComponent(mapLabel)}`
		);

		return hits;
	}

	const cardHits = (t: TournamentSummary) =>
		getSearchHits(t, searchText).map(({ kind, label, suffix }) => ({
			label: HIT_LABELS[kind](),
			name: label,
			suffix
		}));

	let seo = $derived(buildTournamentArchiveSeo(tournaments, data.origin ?? page.url.origin));
</script>

<Seo
	title={seo.title}
	description={seo.description}
	canonicalUrl={seo.canonicalUrl}
	image={seo.imageUrl}
	jsonLd={seo.jsonLd}
/>

<ContentLayout>
	<div class="flex flex-col gap-2 tablet-sm:gap-4">
		<div class="flex flex-wrap items-center gap-2 tablet-sm:gap-3">
			<h1 class="mr-auto text-[22px] font-bold text-white max-tablet-sm:w-full tablet-sm:text-2xl">
				{m.tournaments()}
			</h1>
			<Segmented
				label={m.archive_categories()}
				value={activeCategory}
				options={[
					{ value: 'official', label: m.archive_official({ count: officialCount }) },
					{ value: 'unofficial', label: m.archive_unofficial({ count: unofficialCount }) }
				]}
				onchange={showCategory}
				class="max-tablet-sm:w-full"
			/>
			<span class="relative min-w-0 grow basis-32 tablet-sm:max-w-65">
				<SearchIcon
					size={16}
					class="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-gray-400"
				/>
				<input
					id="tournament-search"
					type="search"
					bind:value={searchText}
					aria-label={m.archive_search_label()}
					title={m.archive_search_label()}
					placeholder={m.archive_search_placeholder()}
					class="h-9 w-full truncate rounded-[10px] border border-[#3C3C3C] bg-[#2A2A2A] pr-3 pl-9 text-[13px] text-white placeholder-gray-400 hover:border-[#5A5A5A] tablet-sm:text-sm"
				/>
			</span>
			<button
				type="button"
				aria-expanded={areFiltersOpen}
				aria-controls="tournament-filters"
				onclick={() => (areFiltersOpen = !areFiltersOpen)}
				class="flex h-9 shrink-0 cursor-pointer items-center gap-2 rounded-[10px] border border-[#3C3C3C] px-3 text-[13px] font-semibold tablet-sm:text-sm {areFiltersOpen
					? 'bg-[#E5E5E5] text-black'
					: 'bg-[#2A2A2A] text-gray-100 hover:border-[#5A5A5A]'}"
			>
				<SlidersHorizontalIcon size={16} aria-hidden="true" />
				{m.archive_filters()}
				{#if filterCount}
					<span
						class="grid h-4.5 min-w-4.5 place-items-center rounded-full bg-pink-600 px-1 text-[11px] font-bold text-white"
					>
						{filterCount}
					</span>
				{/if}
			</button>
		</div>

		<div
			id="tournament-filters"
			hidden={!areFiltersOpen}
			class="grid-cols-2 gap-2 rounded-xl border border-[#3C3C3C] bg-[#2A2A2A] p-3 not-[[hidden]]:grid tablet-sm:grid-cols-3 tablet-sm:gap-4 tablet-sm:p-4"
		>
			<label class="flex min-w-0 flex-col gap-1 text-xs font-semibold text-gray-400">
				{m.archive_year()}
				<SelectBox
					id="tournament-year"
					label={m.archive_year()}
					value={selectedYear}
					options={[
						{ value: 'all', label: m.archive_all_years() },
						...years.map((year) => ({ value: String(year), label: String(year) }))
					]}
					onchange={(year) => (selectedYear = year)}
				/>
			</label>
			<label class="flex min-w-0 flex-col gap-1 text-xs font-semibold text-gray-400">
				{m.format()}
				<SelectBox
					id="tournament-format"
					label={m.format()}
					value={selectedFormat}
					options={[
						{ value: 'all', label: m.archive_all_formats() },
						...formats.map((format) => ({
							value: format,
							label: formatTournamentFormat(format).toUpperCase()
						}))
					]}
					onchange={(format) => (selectedFormat = format)}
				/>
			</label>
			<label
				class="flex min-w-0 flex-col gap-1 text-xs font-semibold text-gray-400 max-tablet-sm:col-span-2"
			>
				{m.archive_sort_by()}
				<SelectBox
					id="tournament-sort"
					label={m.archive_sort_by()}
					value={sortBy}
					options={SORTS.map((value) => ({ value, label: SORT_LABELS[value]() }))}
					onchange={(value) => (sortBy = value as typeof sortBy)}
				/>
			</label>
		</div>

		{#if !isLoading && activeCategory === 'official' && hallOfFame.length > 0}
			<HallOfFame entries={hallOfFame} />
		{/if}

		{#if isLoading}
			<div
				class="flex items-center justify-center gap-3 rounded-xl border border-[#3C3C3C] bg-[#2A2A2A] py-16 text-sm text-gray-400"
			>
				<LoaderCircleIcon size={20} class="animate-spin text-pink-400" />
				{m.archive_loading()}
			</div>
		{:else if loadError}
			<div
				class="rounded-xl border border-[#3C3C3C] bg-[#2A2A2A] px-4 py-16 text-center text-sm text-red-400"
			>
				{loadError}
			</div>
		{:else if filteredTournaments.length === 0}
			<div
				class="rounded-xl border border-[#3C3C3C] bg-[#2A2A2A] px-4 py-16 text-center text-sm text-gray-400"
			>
				{#if activeCategory === 'unofficial' && unofficialCount === 0}
					<p class="font-semibold text-white">{m.archive_no_unofficial()}</p>
				{:else}
					<p class="font-semibold text-white">{m.archive_empty()}</p>
					<p class="mt-1">
						{#if tournaments.length === 0}
							{m.archive_import_hint()}
							<code class="rounded bg-[#1A1A1A] px-1.5 py-0.5 text-pink-400">
								pnpm run import:tournaments
							</code>.
						{:else}
							{m.archive_empty_hint()}
						{/if}
					</p>
				{/if}
			</div>
		{:else}
			<div
				class="grid gap-2 tablet-sm:mt-2 tablet-sm:grid-cols-2 tablet-sm:gap-4 desktop-sm:grid-cols-3 desktop-sm:gap-5"
			>
				{#each filteredTournaments as tournament, i (tournament.slug)}
					{const isWide = $derived(i === 0 && tournament.status === 'ongoing')}
					{const isLater = $derived(isShortened && i >= FIRST_CARDS)}
					{#if isByDate && tournament.year !== filteredTournaments[i - 1]?.year}
						<h2
							class="pt-1.5 text-[13px] font-semibold text-gray-400 tablet-sm:hidden {isLater
								? 'max-tablet-sm:hidden'
								: ''}"
						>
							{tournament.year}
						</h2>
					{/if}
					<div
						class="flex min-w-0 *:grow {isWide ? 'tablet-sm:col-span-full' : ''} {isLater
							? 'max-tablet-sm:hidden'
							: ''}"
					>
						<TournamentCard {tournament} wide={isWide} hits={cardHits(tournament)} />
					</div>
				{/each}
			</div>
			{#if isShortened}
				<button
					type="button"
					onclick={() => (isAllShown = true)}
					class="h-10 cursor-pointer rounded-[10px] border border-[#3C3C3C] bg-[#2A2A2A] text-sm font-semibold text-white hover:border-[#5A5A5A] tablet-sm:hidden"
				>
					{m.show_more()}
				</button>
			{/if}
		{/if}
	</div>
</ContentLayout>
