<script lang="ts">
	import { m } from '#lib/paraglide/messages.js';
	import Seo from '#lib/components/layouts/Seo.svelte';
	import SearchBar from '#lib/components/ui/SearchBar.svelte';
	import ContentLayout from '#lib/components/layouts/ContentLayout.svelte';
	import Footer from '#lib/components/layouts/Footer.svelte';
	import LeaderboardFilters from '#lib/components/leaderboard/LeaderboardFilters.svelte';
	import LeaderboardTable from '#lib/components/leaderboard/LeaderboardTable.svelte';
	import LeaderboardRow from '#lib/components/leaderboard/LeaderboardRow.svelte';
	import LeaderboardCard from '#lib/components/leaderboard/LeaderboardCard.svelte';
	import { TrophyIcon } from '@lucide/svelte';
	import type { LeaderboardPlayer } from '#lib/services/leaderboardService.ts';
	import type { FilterDef } from '#lib/components/leaderboard/LeaderboardFilters.svelte';
	import { page } from '$app/state';
	import { goto } from '$app/navigation';
	import { localHref } from '#lib/utils/localHref.ts';
	import { getLeaderboardCountries } from '#lib/utils/countries.ts';
	import { computeRank } from '#lib/utils/leaderboard.ts';

	const PLAYERS_PER_PAGE = 50;

	const countries = getLeaderboardCountries();
	let rankingType = $state<'pp' | 'score'>(
		(page.url.searchParams.get('type') as 'pp' | 'score') || 'pp'
	);
	let selectedCountry = $state<string>(page.url.searchParams.get('country') || 'all');
	let currentPage = $state(parseInt(page.url.searchParams.get('page') || '1', 10));

	let isLoading = $state(true);
	let players = $state<LeaderboardPlayer[]>([]);
	let totalPages = $state(10);
	let totalCount = $state(0);

	let fetchController: AbortController | null = null;

	const filters = $derived<FilterDef[]>([
		{
			id: 'ranking-type',
			label: m.leaderboard_ranking_type(),
			value: rankingType,
			options: [
				{ value: 'pp', label: m.leaderboard_pp_ranking() },
				{ value: 'score', label: m.leaderboard_score_ranking() }
			],
			onChange: (v) => handleFilterChange(v as 'pp' | 'score', selectedCountry)
		},
		{
			id: 'country-filter',
			label: m.leaderboard_country_filter(),
			value: selectedCountry,
			options: countries.map((c) => ({ value: c.code, label: c.name })),
			onChange: (v) => handleFilterChange(rankingType, v)
		}
	]);

	const columns = $derived([
		{ key: 'rank', label: m.rank(), align: 'left' as const, width: 'w-20' },
		{ key: 'player', label: m.player(), align: 'left' as const },
		{
			key: 'primary',
			label: rankingType === 'score' ? m.score() : m.leaderboard_performance(),
			align: 'right' as const
		},
		{ key: 'accuracy', label: m.accuracy(), align: 'right' as const },
		{ key: 'playcount', label: m.leaderboard_playcount(), align: 'right' as const }
	]);

	async function fetchLeaderboard() {
		// Cancel any pending request
		if (fetchController) fetchController.abort();
		fetchController = new AbortController();
		const signal = fetchController.signal;
		isLoading = true;

		try {
			const response = await fetch(
				`/api/leaderboard?type=${rankingType}&country=${selectedCountry}&page=${currentPage}&limit=${PLAYERS_PER_PAGE}`,
				{ signal }
			);
			if (!response.ok) return;
			const data = await response.json();
			if (!signal.aborted) {
				players = data.players;
				totalPages = data.totalPages;
				totalCount = totalPages * PLAYERS_PER_PAGE;
			}
		} catch (error) {
			if (error instanceof Error && error.name === 'AbortError') return;
			console.error('Failed to fetch leaderboard:', error);
		} finally {
			if (!signal.aborted) isLoading = false;
		}
	}

	function updateUrl() {
		const params = new URL(page.url.href).searchParams;
		params.delete('type');
		params.delete('country');
		params.delete('page');
		if (rankingType !== 'pp') params.set('type', rankingType);
		if (selectedCountry !== 'all') params.set('country', selectedCountry);
		if (currentPage !== 1) params.set('page', currentPage.toString());
		const qs = params.toString();
		goto(qs ? `${localHref('/leaderboard')}?${qs}` : localHref('/leaderboard'), {
			reset: false,
			replaceState: false
		});
	}

	function handleFilterChange(type: 'pp' | 'score', country: string) {
		rankingType = type;
		selectedCountry = country;
		currentPage = 1;
		updateUrl();
		fetchLeaderboard();
	}

	function handlePageChange(p: number) {
		currentPage = p;
		updateUrl();
		fetchLeaderboard();
		window.scrollTo({ top: 0, behavior: 'smooth' });
	}

	// Sync state with URL changes (browser back/forward) and fetch data
	$effect(() => {
		const urlType = (page.url.searchParams.get('type') as 'pp' | 'score') || 'pp';
		const urlCountry = page.url.searchParams.get('country') || 'all';
		const urlPage = parseInt(page.url.searchParams.get('page') || '1', 10);

		// Check if URL differs from current state
		const stateChanged =
			rankingType !== urlType || selectedCountry !== urlCountry || currentPage !== urlPage;

		// Update state to match URL
		if (stateChanged) {
			rankingType = urlType;
			selectedCountry = urlCountry;
			currentPage = urlPage;
		}

		// Always fetch with current state (whether from URL change or initial load)
		fetchLeaderboard();
	});
</script>

<Seo title="{m.leaderboard()} - osu!droid Hub" description={m.leaderboard_description()} />

<SearchBar />

<ContentLayout>
	<div class="flex flex-col gap-6 py-6">
		<div class="flex items-center gap-4">
			<div class="flex items-center justify-center size-16 rounded-2xl">
				<TrophyIcon size={32} class="text-white" />
			</div>
			<div>
				<h1 class="text-3xl tablet-sm:text-4xl font-extrabold text-white">{m.leaderboard()}</h1>
				<p class="text-gray-400 mt-1">{m.leaderboard_subtitle()}</p>
			</div>
		</div>

		<LeaderboardFilters {filters} />

		<LeaderboardTable
			rows={players}
			{columns}
			{isLoading}
			{currentPage}
			{totalPages}
			pageSize={PLAYERS_PER_PAGE}
			{totalCount}
			emptyMessage={m.leaderboard_empty()}
			loadingMessage={m.leaderboard_loading()}
			onPageChange={handlePageChange}
			getRowKey={(player) => player.userId}
		>
			{#snippet row(player, i)}
				<LeaderboardRow
					userId={player.userId}
					username={player.username}
					country={player.country}
					rank={computeRank(currentPage, PLAYERS_PER_PAGE, i)}
					primaryValue={rankingType === 'score' ? (player.score ?? 0) : (player.pp ?? 0)}
					primaryLabel={rankingType === 'score' ? m.leaderboard_score_unit() : 'pp'}
					accuracy={player.accuracy}
					playcount={player.playcount}
				/>
			{/snippet}
			{#snippet card(player, i)}
				<LeaderboardCard
					userId={player.userId}
					username={player.username}
					country={player.country}
					rank={computeRank(currentPage, PLAYERS_PER_PAGE, i)}
					primaryValue={rankingType === 'score' ? (player.score ?? 0) : (player.pp ?? 0)}
					primaryLabel={rankingType === 'score' ? m.leaderboard_score_unit() : 'pp'}
					accuracy={player.accuracy}
					playcount={player.playcount}
				/>
			{/snippet}
		</LeaderboardTable>
	</div>
</ContentLayout>

<Footer />
