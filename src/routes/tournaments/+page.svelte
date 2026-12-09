<script lang="ts">
	import SearchBar from '#lib/components/ui/SearchBar.svelte';
	import ExternalLink from '#lib/components/ui/ExternalLink.svelte';
	import ContentLayout from '#lib/components/layouts/ContentLayout.svelte';
	import Footer from '#lib/components/layouts/Footer.svelte';
	import TournamentBanner from '#lib/components/tournaments/TournamentBanner.svelte';
	import HallOfFame from '#lib/components/tournaments/HallOfFame.svelte';
	import type { PageData } from './$types';
	import type { HallOfFameEntry, TournamentSummary } from '#lib/models/tournament.ts';
	import { resolve } from '$app/paths';
	import { SvelteSet } from 'svelte/reactivity';
	import {
		ExternalLinkIcon,
		FileCode2Icon,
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
	const formats = $derived(clientPayload?.formats ?? data.formats);

	let activeCategory = $state<'official' | 'unofficial'>('official');
	let selectedYear = $state('all');
	let selectedFormat = $state('all');
	let searchText = $state('');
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
						idx.maps.some((m) => m.toLowerCase().includes(q))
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
				loadError = 'Unable to load tournament archive.';
			})
			.finally(() => {
				if (!cancelled) isLoading = false;
			});

		return () => {
			cancelled = true;
		};
	});

	function getSearchHits(
		t: TournamentSummary,
		query: string
	): Array<{ kind: 'Player' | 'Team' | 'Staff' | 'Map'; label: string; hash: string }> {
		const q = query.trim().toLowerCase();
		if (!q) return [];
		const hits: Array<{ kind: 'Player' | 'Team' | 'Staff' | 'Map'; label: string; hash: string }> =
			[];
		const idx = t.searchIndex;

		const matchedPlayers = new SvelteSet<string>();
		for (const p of idx?.players ?? []) {
			if (p.toLowerCase().includes(q)) matchedPlayers.add(p);
		}
		for (const s of t.podium) {
			for (const p of s.players) {
				if (p.username.toLowerCase().includes(q)) matchedPlayers.add(p.username);
			}
		}
		for (const p of matchedPlayers) {
			if (hits.length >= 3) break;
			hits.push({ kind: 'Player', label: p, hash: `#standings=${encodeURIComponent(p)}` });
		}

		for (const team of idx?.teams ?? []) {
			if (hits.length >= 3) break;
			if (team.toLowerCase().includes(q)) {
				hits.push({ kind: 'Team', label: team, hash: `#standings=${encodeURIComponent(team)}` });
			}
		}

		for (const staffName of idx?.staff ?? []) {
			if (hits.length >= 3) break;
			if (staffName.toLowerCase().includes(q)) {
				hits.push({
					kind: 'Staff',
					label: staffName,
					hash: `#staff=${encodeURIComponent(staffName)}`
				});
			}
		}

		for (const mapName of idx?.maps ?? []) {
			if (hits.length >= 3) break;
			if (mapName.toLowerCase().includes(q)) {
				hits.push({ kind: 'Map', label: mapName, hash: '#mappools' });
			}
		}

		return hits;
	}

	function podiumColor(rankIndex: number): string {
		if (rankIndex === 0) return 'text-amber-400';
		if (rankIndex === 1) return 'text-slate-300';
		return 'text-orange-400';
	}
</script>

<svelte:head>
	<title>Tournaments - osu!droid</title>
	<meta property="og:title" content="Tournaments - osu!droid" />
	<meta
		property="og:description"
		content="Unified archive of osu!droid Discord Tournaments: standings, mappools, brackets, winners, and player histories."
	/>
</svelte:head>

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
				<h1 class="text-3xl tablet-sm:text-4xl font-extrabold text-white">Tournaments Archive</h1>
				<p class="text-gray-400 mt-1">
					Unified standings, brackets, mappools, and historical results from osu!droid tournaments
				</p>
			</div>
		</div>

		<div
			class="flex flex-wrap items-center gap-2 border-b border-[#383838] pb-3"
			role="tablist"
			aria-label="Tournament Categories"
		>
			<button
				type="button"
				role="tab"
				aria-selected={activeCategory === 'official'}
				onclick={() => (activeCategory = 'official')}
				class="px-4 py-2 rounded-xl text-sm font-semibold transition-colors cursor-pointer {activeCategory ===
				'official'
					? 'bg-pink-600 text-white'
					: 'bg-[#2A2A2A] text-gray-300 hover:bg-[#353535]'}"
			>
				Official (ODDT) ({officialCount})
			</button>
			<button
				type="button"
				role="tab"
				aria-selected={activeCategory === 'unofficial'}
				onclick={() => (activeCategory = 'unofficial')}
				class="px-4 py-2 rounded-xl text-sm font-semibold transition-colors cursor-pointer {activeCategory ===
				'unofficial'
					? 'bg-pink-600 text-white'
					: 'bg-[#2A2A2A] text-gray-300 hover:bg-[#353535]'}"
			>
				Unofficial ({unofficialCount})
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
					Search
				</label>
				<div class="relative">
					<SearchIcon size={16} class="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
					<input
						id="tournament-search"
						type="search"
						bind:value={searchText}
						placeholder="Search tournament, player, team, map, staff..."
						class="w-full pl-9 pr-3 py-2 bg-[#3D3D3D] border border-gray-600 rounded-xl text-sm text-white placeholder-gray-400 focus:outline-none focus:border-pink-500"
					/>
				</div>
			</div>

			<div>
				<label
					for="tournament-year"
					class="block text-xs font-semibold uppercase tracking-wider text-gray-400 mb-1.5"
				>
					Year
				</label>
				<select
					id="tournament-year"
					bind:value={selectedYear}
					class="select w-full bg-[#3D3D3D] border-gray-600 focus:border-pink-500 rounded-xl text-sm"
				>
					<option value="all">All Years</option>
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
					Format
				</label>
				<select
					id="tournament-format"
					bind:value={selectedFormat}
					class="select w-full bg-[#3D3D3D] border-gray-600 focus:border-pink-500 rounded-xl text-sm"
				>
					<option value="all">All Formats</option>
					{#each formats as fmt (fmt)}
						<option value={fmt}>{fmt.toUpperCase()}</option>
					{/each}
				</select>
			</div>

			<div>
				<label
					for="tournament-sort"
					class="block text-xs font-semibold uppercase tracking-wider text-gray-400 mb-1.5"
				>
					Sort By
				</label>
				<select
					id="tournament-sort"
					bind:value={sortBy}
					class="select w-full bg-[#3D3D3D] border-gray-600 focus:border-pink-500 rounded-xl text-sm"
				>
					<option value="newest">Newest First</option>
					<option value="oldest">Oldest First</option>
					<option value="participants">Most Participants</option>
					<option value="matches">Most Matches</option>
					<option value="maps">Most Maps</option>
				</select>
			</div>
		</div>

		{#if isLoading}
			<div class="bg-[#2A2A2A] rounded-2xl py-20 flex items-center justify-center gap-3">
				<LoaderCircleIcon size={24} class="animate-spin text-pink-500" />
				<span class="text-gray-400">Loading tournaments archive...</span>
			</div>
		{:else if loadError}
			<div class="bg-[#2A2A2A] rounded-2xl py-16 text-center text-red-400">{loadError}</div>
		{:else if filteredTournaments.length === 0}
			<div class="bg-[#2A2A2A] border border-[#3C3C3C] rounded-2xl py-14 px-6 text-center">
				{#if activeCategory === 'unofficial' && unofficialCount === 0}
					<FileCode2Icon size={40} class="mx-auto text-pink-400 mb-3" />
					<p class="text-white font-semibold text-base">No unofficial tournaments added yet</p>
					<p class="text-sm text-gray-400 mt-1.5 max-w-xl mx-auto">
						Developers can add any community or custom tournament by generating or dropping a
						validated JSON file into <code class="px-1.5 py-0.5 rounded bg-[#1A1A1A] text-pink-300">
							data/tournaments/unofficial/&lt;slug&gt;.json
						</code>.
					</p>
					<div
						class="mt-4 inline-flex flex-col gap-1.5 text-left bg-[#1A1A1A] border border-[#353535] rounded-xl p-3.5 text-xs text-gray-300"
					>
						<div>
							<span class="text-gray-500">1. Scaffold starter file:</span>
							<code class="ml-1.5 text-pink-300">
								pnpm run tournament:init my-cup -- --name "My Cup" --format 2v2
							</code>
						</div>
						<div>
							<span class="text-gray-500">2. Validate schema:</span>
							<code class="ml-1.5 text-emerald-300">pnpm run tournament:validate</code>
						</div>
					</div>
				{:else}
					<TrophyIcon size={40} class="mx-auto text-gray-500 mb-3" />
					<p class="text-white font-semibold">No tournaments found</p>
					<p class="text-sm text-gray-400 mt-1">
						{#if tournaments.length === 0}
							Import archived Google Sheets via <code
								class="px-1.5 py-0.5 rounded bg-[#1A1A1A] text-pink-400"
							>
								pnpm run import:tournaments
							</code>.
						{:else}
							Try adjusting your search or filter criteria.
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
						<a href={resolve(`tournaments/${tournament.slug}`)} class="block">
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
										{@const code = entry.countryCode ?? entry.players[0]?.countryCode}
										<div class="flex items-center justify-between text-sm">
											<span class="flex items-center gap-2 min-w-0">
												<MedalIcon size={14} class="{podiumColor(idx)} shrink-0" />
												<span class="font-bold {podiumColor(idx)} w-8 shrink-0">
													{entry.placement}
												</span>
												{#if code}
													<span class="fi fi-{code.toLowerCase()} rounded-xs shrink-0"></span>
												{/if}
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
									{tournament.status === 'upcoming'
										? `${tournament.participantCount} registered players so far.`
										: 'Check full standings and tournament sheet for historical placements.'}
								</p>
							{/if}

							{#if searchText.trim()}
								{@const hits = getSearchHits(tournament, searchText)}
								{#if hits.length > 0}
									<div class="flex flex-wrap items-center gap-1.5">
										{#each hits as hit (`${tournament.slug}-${hit.kind}-${hit.label}`)}
											<!-- eslint-disable svelte/no-navigation-without-resolve -->
											<a
												href={`${resolve(`tournaments/${tournament.slug}`)}${hit.hash}`}
												class="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-pink-500/15 hover:bg-pink-500/25 border border-pink-500/30 text-[11px] text-pink-200 max-w-full transition-colors"
											>
												<!-- eslint-enable svelte/no-navigation-without-resolve -->
												<span class="font-bold text-pink-400 shrink-0">{hit.kind}:</span>
												<span class="truncate">{hit.label}</span>
											</a>
										{/each}
									</div>
								{/if}
							{/if}

							<div class="flex items-center justify-between gap-3 pt-3 border-t border-[#383838]">
								<div class="flex flex-wrap items-center gap-2 text-[11px] text-gray-400">
									{#if tournament.hasBracket}
										<span class="px-2 py-0.5 rounded bg-[#1F1F1F] text-sky-300">Bracket</span>
									{/if}
									{#if tournament.hasQualifiers}
										<span class="px-2 py-0.5 rounded bg-[#1F1F1F] text-purple-300">Qualifiers</span>
									{/if}
									{#if tournament.staffCount > 0}
										<span class="px-2 py-0.5 rounded bg-[#1F1F1F] text-gray-300">
											{tournament.staffCount} staff
										</span>
									{/if}
								</div>

								<div class="flex items-center gap-2">
									{#if tournament.links.sheet}
										<ExternalLink
											href={tournament.links.sheet}
											class="px-2.5 py-1.5 rounded-lg text-xs font-medium bg-[#1F1F1F] hover:bg-[#333333] text-gray-300 border border-[#3C3C3C] flex items-center gap-1 transition-colors"
										>
											Sheet
											<ExternalLinkIcon size={11} />
										</ExternalLink>
									{/if}
									<a
										href={resolve(`tournaments/${tournament.slug}`)}
										class="px-3 py-1.5 rounded-lg text-xs font-semibold bg-pink-600 hover:bg-pink-700 text-white transition-colors"
									>
										View Details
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
