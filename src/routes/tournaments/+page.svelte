<script lang="ts">
	import SearchBar from '#lib/components/ui/SearchBar.svelte';
	import ExternalLink from '#lib/components/ui/ExternalLink.svelte';
	import ContentLayout from '#lib/components/layouts/ContentLayout.svelte';
	import Footer from '#lib/components/layouts/Footer.svelte';
	import type { TournamentSummary } from '#lib/models/tournament.ts';
	import { resolve } from '$app/paths';
	import {
		CalendarIcon,
		ExternalLinkIcon,
		LayersIcon,
		LoaderCircleIcon,
		MedalIcon,
		SearchIcon,
		TrophyIcon,
		UsersIcon
	} from '@lucide/svelte';

	let isLoading = $state(true);
	let loadError = $state<string | null>(null);
	let tournaments = $state<TournamentSummary[]>([]);
	let years = $state<number[]>([]);
	let formats = $state<string[]>([]);

	let selectedYear = $state('all');
	let selectedFormat = $state('all');
	let searchText = $state('');

	let filteredTournaments = $derived.by(() => {
		const q = searchText.trim().toLowerCase();
		return tournaments.filter((t) => {
			if (selectedYear !== 'all' && String(t.year) !== selectedYear) return false;
			if (selectedFormat !== 'all' && t.format !== selectedFormat) return false;
			if (q) {
				const haystack = `${t.name} ${t.shortName} ${t.slug} ${t.year}`.toLowerCase();
				const podiumMatch = t.podium.some((s) =>
					s.players.some((p) => p.username.toLowerCase().includes(q))
				);
				if (!haystack.includes(q) && !podiumMatch) return false;
			}
			return true;
		});
	});

	$effect(() => {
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
				};
			})
			.then((data) => {
				if (cancelled) return;
				tournaments = data.tournaments ?? [];
				years = data.years ?? [];
				formats = data.formats ?? [];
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
		content="Unified archive of osu!droid Discord Tournaments: standings, mappools, winners, and player histories."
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
					Unified standings, mappools, and historical results from osu!droid tournaments
				</p>
			</div>
		</div>

		<div
			class="bg-[#2A2A2A] border border-[#3C3C3C] rounded-2xl p-4 tablet-sm:p-5 grid grid-cols-1 tablet-sm:grid-cols-3 gap-4"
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
						placeholder="Tournament, year, or podium player..."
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
		</div>

		{#if isLoading}
			<div class="bg-[#2A2A2A] rounded-2xl py-20 flex items-center justify-center gap-3">
				<LoaderCircleIcon size={24} class="animate-spin text-pink-500" />
				<span class="text-gray-400">Loading tournaments archive...</span>
			</div>
		{:else if loadError}
			<div class="bg-[#2A2A2A] rounded-2xl py-16 text-center text-red-400">{loadError}</div>
		{:else if filteredTournaments.length === 0}
			<div class="bg-[#2A2A2A] border border-[#3C3C3C] rounded-2xl py-16 px-6 text-center">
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
			</div>
		{:else}
			<div class="grid grid-cols-1 tablet-lg:grid-cols-2 gap-4">
				{#each filteredTournaments as tournament (tournament.slug)}
					<div
						class="bg-[#2A2A2A] border border-[#3C3C3C] hover:border-pink-500/50 rounded-2xl p-5 flex flex-col justify-between gap-4 transition-colors"
					>
						<div>
							<div class="flex items-start justify-between gap-3">
								<div class="min-w-0">
									<div class="flex flex-wrap items-center gap-2 mb-2">
										<span
											class="px-2 py-0.5 rounded-md text-xs font-bold bg-pink-500/15 text-pink-300 border border-pink-500/30"
										>
											{tournament.shortName}
										</span>
										<span
											class="px-2 py-0.5 rounded-md text-xs font-semibold uppercase bg-[#1D1D1D] text-gray-300 border border-gray-700"
										>
											{tournament.format}
										</span>
										<span
											class="px-2 py-0.5 rounded-md text-xs font-semibold capitalize bg-emerald-500/10 text-emerald-300 border border-emerald-500/30"
										>
											{tournament.status}
										</span>
									</div>
									<a
										href={resolve(`tournaments/${tournament.slug}`)}
										class="text-xl font-bold text-white hover:text-pink-300 transition-colors block"
									>
										{tournament.name}
									</a>
									<p class="text-xs text-gray-400 flex items-center gap-1.5 mt-1">
										<CalendarIcon size={12} />
										<span>
											{tournament.startDate}{tournament.endDate ? ` → ${tournament.endDate}` : ''}
										</span>
									</p>
								</div>
							</div>

							{#if tournament.podium.length > 0}
								<div class="mt-4 pt-3 border-t border-[#383838] flex flex-col gap-1.5">
									{#each tournament.podium as entry, idx (`${tournament.slug}-podium-${idx}`)}
										<div class="flex items-center justify-between text-sm">
											<span class="flex items-center gap-2 min-w-0">
												<MedalIcon size={14} class="{podiumColor(idx)} shrink-0" />
												<span class="font-bold {podiumColor(idx)} w-8 shrink-0">
													{entry.placement}
												</span>
												<span class="text-white font-medium truncate">
													{entry.teamName
														? `${entry.teamName} (${entry.players.map((p) => p.username).join(', ')})`
														: entry.players.map((p) => p.username).join(', ')}
												</span>
											</span>
										</div>
									{/each}
								</div>
							{/if}
						</div>

						<div class="flex items-center justify-between gap-3 pt-3 border-t border-[#383838]">
							<div class="flex items-center gap-4 text-xs text-gray-400">
								<span class="flex items-center gap-1">
									<UsersIcon size={13} />
									{tournament.participantCount} players
								</span>
								{#if tournament.mappoolCount > 0}
									<span class="flex items-center gap-1">
										<LayersIcon size={13} />
										{tournament.mappoolCount} maps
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
				{/each}
			</div>
		{/if}
	</div>
</ContentLayout>

<Footer />
