<script lang="ts">
	import { m } from '#lib/paraglide/messages.js';
	import {
		formatPlacement,
		formatTournamentFormat,
		podiumColor
	} from '#lib/utils/tournamentLabels.ts';
	import Seo from '#lib/components/layouts/Seo.svelte';
	import SearchBar from '#lib/components/ui/SearchBar.svelte';
	import ExternalLink from '#lib/components/ui/ExternalLink.svelte';
	import ContentLayout from '#lib/components/layouts/ContentLayout.svelte';
	import Footer from '#lib/components/layouts/Footer.svelte';
	import TournamentBanner from '#lib/components/tournaments/TournamentBanner.svelte';
	import HallOfFame from '#lib/components/tournaments/HallOfFame.svelte';
	import type { PageData } from './$types';
	import type { HallOfFameEntry, TournamentSummary } from '#lib/models/tournament.ts';
	import { page } from '$app/state';
	import { localHref } from '#lib/utils/localHref.ts';
	import { buildTournamentArchiveSeo } from '#lib/utils/tournamentSeo.ts';
	import { resolveTeamCountryDisplay } from '#lib/utils/tournamentFlags.ts';
	import { SvelteSet } from 'svelte/reactivity';
	import {
		ExternalLinkIcon,
		LoaderCircleIcon,
		MedalIcon,
		SearchIcon,
		TrophyIcon
	} from '@lucide/svelte';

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

	let sortBy = $state<'newest' | 'oldest' | 'participants' | 'matches' | 'maps'>('newest');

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
			const edA = a.edition ?? a.year;
			const edB = b.edition ?? b.year;
			if (sortBy === 'oldest') return edA - edB;
			if (sortBy === 'participants') {
				return b.participantCount - a.participantCount || edB - edA;
			}
			if (sortBy === 'matches') {
				return b.matchCount - a.matchCount || edB - edA;
			}
			if (sortBy === 'maps') {
				return b.mappoolCount - a.mappoolCount || edB - edA;
			}
			return edB - edA;
		});

		return filtered;
	});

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

	let seo = $derived(buildTournamentArchiveSeo(tournaments, data.origin ?? page.url.origin));
</script>

<Seo
	title={seo.title}
	description={seo.description}
	canonicalUrl={seo.canonicalUrl}
	image={seo.imageUrl}
	jsonLd={seo.jsonLd}
/>

<SearchBar />

<ContentLayout>
	<div class="flex flex-col gap-6 py-6">
		<div class="flex items-center gap-4">
			<div
				class="flex items-center justify-center size-16 rounded-2xl bg-[#2A2A2A] border border-[#3C3C3C]"
			>
				<TrophyIcon size={32} class="text-pink-400" />
			</div>
			<div>
				<h1 class="text-3xl tablet-sm:text-4xl font-extrabold text-white">{m.archive_title()}</h1>
				<p class="text-gray-400 mt-1">
					{m.archive_subtitle()}
				</p>
			</div>
		</div>

		<div
			class="flex flex-wrap items-center gap-2 border-b border-[#383838] pb-3"
			role="group"
			aria-label={m.archive_categories()}
		>
			<button
				type="button"
				aria-pressed={activeCategory === 'official'}
				onclick={() => showCategory('official')}
				class="px-4 py-2 rounded-xl text-sm font-semibold transition-colors cursor-pointer {activeCategory ===
				'official'
					? 'bg-pink-600 text-white'
					: 'bg-[#2A2A2A] text-gray-300 hover:bg-[#353535]'}"
			>
				{m.archive_official({ count: officialCount })}
			</button>
			<button
				type="button"
				aria-pressed={activeCategory === 'unofficial'}
				onclick={() => showCategory('unofficial')}
				class="px-4 py-2 rounded-xl text-sm font-semibold transition-colors cursor-pointer {activeCategory ===
				'unofficial'
					? 'bg-pink-600 text-white'
					: 'bg-[#2A2A2A] text-gray-300 hover:bg-[#353535]'}"
			>
				{m.archive_unofficial({ count: unofficialCount })}
			</button>
		</div>

		{#if !isLoading && activeCategory === 'official' && hallOfFame.length > 0}
			<HallOfFame entries={hallOfFame} />
		{/if}

		<div
			class="bg-[#2A2A2A] border border-[#3C3C3C] rounded-2xl p-4 tablet-sm:p-5 grid grid-cols-1 tablet-sm:grid-cols-2 desktop-sm:grid-cols-4 gap-4"
		>
			<div>
				<label
					for="tournament-search"
					class="block text-xs font-semibold uppercase tracking-wider text-gray-400 mb-1.5"
				>
					{m.search()}
				</label>
				<div class="relative">
					<SearchIcon size={16} class="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
					<input
						id="tournament-search"
						type="search"
						bind:value={searchText}
						placeholder={m.archive_search_placeholder()}
						class="w-full pl-9 pr-3 py-2 bg-[#3D3D3D] border border-gray-600 rounded-xl text-sm text-white placeholder-gray-400"
					/>
				</div>
			</div>

			<div>
				<label
					for="tournament-year"
					class="block text-xs font-semibold uppercase tracking-wider text-gray-400 mb-1.5"
				>
					{m.archive_year()}
				</label>
				<select
					id="tournament-year"
					bind:value={selectedYear}
					class="select w-full bg-[#3D3D3D] border-gray-600 rounded-xl text-sm"
				>
					<option value="all">{m.archive_all_years()}</option>
					{#each years as y (y)}
						<option value={String(y)}>{y}</option>
					{/each}
				</select>
			</div>

			<div>
				<label
					for="tournament-format"
					class="block text-xs font-semibold uppercase tracking-wider text-gray-400 mb-1.5"
				>
					{m.format()}
				</label>
				<select
					id="tournament-format"
					bind:value={selectedFormat}
					class="select w-full bg-[#3D3D3D] border-gray-600 rounded-xl text-sm"
				>
					<option value="all">{m.archive_all_formats()}</option>
					{#each formats as fmt (fmt)}
						<option value={fmt}>{formatTournamentFormat(fmt).toUpperCase()}</option>
					{/each}
				</select>
			</div>

			<div>
				<label
					for="tournament-sort"
					class="block text-xs font-semibold uppercase tracking-wider text-gray-400 mb-1.5"
				>
					{m.archive_sort_by()}
				</label>
				<select
					id="tournament-sort"
					bind:value={sortBy}
					class="select w-full bg-[#3D3D3D] border-gray-600 rounded-xl text-sm"
				>
					<option value="newest">{m.archive_sort_newest()}</option>
					<option value="oldest">{m.archive_sort_oldest()}</option>
					<option value="participants">{m.archive_sort_participants()}</option>
					<option value="matches">{m.archive_sort_matches()}</option>
					<option value="maps">{m.archive_sort_maps()}</option>
				</select>
			</div>
		</div>

		{#if isLoading}
			<div class="bg-[#2A2A2A] rounded-2xl py-20 flex items-center justify-center gap-3">
				<LoaderCircleIcon size={24} class="animate-spin text-pink-500" />
				<span class="text-gray-400">{m.archive_loading()}</span>
			</div>
		{:else if loadError}
			<div class="bg-[#2A2A2A] rounded-2xl py-16 text-center text-red-400">{loadError}</div>
		{:else if filteredTournaments.length === 0}
			<div class="bg-[#2A2A2A] border border-[#3C3C3C] rounded-2xl py-16 px-6 text-center">
				<TrophyIcon size={40} class="mx-auto text-gray-500 mb-3" />
				{#if activeCategory === 'unofficial' && unofficialCount === 0}
					<p class="text-white font-semibold">{m.archive_no_unofficial()}</p>
				{:else}
					<p class="text-white font-semibold">{m.archive_empty()}</p>
					<p class="text-sm text-gray-400 mt-1">
						{#if tournaments.length === 0}
							{m.archive_import_hint()}
							<code class="px-1.5 py-0.5 rounded bg-[#1A1A1A] text-pink-400">
								pnpm run import:tournaments
							</code>.
						{:else}
							{m.archive_empty_hint()}
						{/if}
					</p>
				{/if}
			</div>
		{:else}
			<div class="grid grid-cols-1 tablet-lg:grid-cols-2 gap-5">
				{#each filteredTournaments as tournament (tournament.slug)}
					<div
						class="bg-[#2A2A2A] border border-[#3C3C3C] hover:border-pink-500/50 rounded-2xl flex flex-col justify-between overflow-hidden transition-colors"
					>
						<a href={localHref(`/tournaments/${tournament.slug}`)} class="block">
							<TournamentBanner
								compact
								shortName={tournament.shortName}
								name={tournament.name}
								format={tournament.format}
								status={tournament.status}
								startDate={tournament.startDate}
								endDate={tournament.endDate}
								bannerUrl={tournament.bannerUrl}
								accentColor={tournament.accentColor}
								participantCount={tournament.participantCount}
								mappoolCount={tournament.mappoolCount}
								matchCount={tournament.matchCount}
							/>
						</a>

						<div class="p-5 flex-1 flex flex-col justify-between gap-4">
							{#if tournament.podium.length > 0}
								<div class="flex flex-col gap-1.5">
									{#each tournament.podium as entry, idx (`${tournament.slug}-podium-${idx}`)}
										{@const color = podiumColor(entry.placementRank ?? idx + 1)}
										{@const countryInfo = resolveTeamCountryDisplay(
											entry.players,
											entry.countryCode,
											entry.country,
											tournament.format
										)}
										<div class="flex items-center justify-between text-sm">
											<span class="flex items-center gap-2 min-w-0">
												<MedalIcon size={14} class="{color} shrink-0" />
												<span class="font-bold {color} w-8 shrink-0">
													{formatPlacement(entry.placement)}
												</span>
												{#each countryInfo.codes as code (code)}
													<span class="fi fi-{code.toLowerCase()} rounded-xs shrink-0"></span>
												{/each}
												<span class="text-white font-medium truncate">
													{entry.teamName
														? `${entry.teamName} (${entry.players.map((p) => p.username).join(', ')})`
														: entry.players.map((p) => p.username).join(', ')}
												</span>
											</span>
										</div>
									{/each}
								</div>
							{:else}
								<p class="text-xs text-gray-400">
									{tournament.status === 'upcoming' && tournament.participantCount
										? m.archive_registered({ count: tournament.participantCount })
										: tournament.links.sheet
											? m.archive_no_podium()
											: m.archive_no_podium_unknown()}
								</p>
							{/if}

							{#if searchText.trim()}
								{@const hits = getSearchHits(tournament, searchText)}
								{#if hits.length > 0}
									<div class="flex flex-wrap items-center gap-1.5">
										{#each hits as hit (`${tournament.slug}-${hit.kind}-${hit.label}`)}
											<a
												href={`${localHref(`/tournaments/${tournament.slug}`)}${hit.suffix}`}
												class="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-pink-500/15 hover:bg-pink-500/25 border border-pink-500/30 text-[11px] text-pink-200 max-w-full transition-colors"
											>
												<span class="font-bold text-pink-400 shrink-0">
													{HIT_LABELS[hit.kind]()}
												</span>
												<span class="truncate">{hit.label}</span>
											</a>
										{/each}
									</div>
								{/if}
							{/if}

							<div class="flex items-center justify-between gap-3 pt-3 border-t border-[#383838]">
								<div class="flex flex-wrap items-center gap-2 text-[11px] text-gray-400">
									{#if tournament.hasBracket}
										<span class="px-2 py-0.5 rounded bg-[#1F1F1F] text-sky-300">{m.bracket()}</span>
									{/if}
									{#if tournament.hasQualifiers}
										<span class="px-2 py-0.5 rounded bg-[#1F1F1F] text-purple-300">
											{m.qualifiers()}
										</span>
									{/if}
									{#if tournament.staffCount > 0}
										<span class="px-2 py-0.5 rounded bg-[#1F1F1F] text-gray-300">
											{m.staff_count({ count: tournament.staffCount })}
										</span>
									{/if}
								</div>

								<div class="flex items-center gap-2">
									{#if tournament.links.sheet}
										<ExternalLink
											href={tournament.links.sheet}
											class="px-2.5 py-1.5 rounded-lg text-xs font-medium bg-[#1F1F1F] hover:bg-[#333333] text-gray-300 border border-[#3C3C3C] flex items-center gap-1 transition-colors"
										>
											{m.archive_sheet()}
											<ExternalLinkIcon size={11} />
										</ExternalLink>
									{/if}
									<a
										href={localHref(`/tournaments/${tournament.slug}`)}
										class="px-3 py-1.5 rounded-lg text-xs font-semibold bg-pink-600 hover:bg-pink-700 text-white transition-colors"
									>
										{m.archive_view_details()}
									</a>
								</div>
							</div>
						</div>
					</div>
				{/each}
			</div>
		{/if}
	</div>
</ContentLayout>

<Footer />
