<script lang="ts">
	import { goto } from '$app/navigation';
	import { page } from '$app/state';
	import ContentLayout from '#lib/components/layouts/ContentLayout.svelte';
	import Seo from '#lib/components/layouts/Seo.svelte';
	import LeaderboardTable, {
		type ColumnDef
	} from '#lib/components/leaderboard/LeaderboardTable.svelte';
	import PodiumCard from '#lib/components/leaderboard/PodiumCard.svelte';
	import Pager from '#lib/components/ui/Pager.svelte';
	import Segmented from '#lib/components/ui/Segmented.svelte';
	import SelectBox from '#lib/components/ui/SelectBox.svelte';
	import { m } from '#lib/paraglide/messages.js';
	import type { LeaderboardPlayer } from '#lib/services/leaderboardService.ts';
	import { getLeaderboardCountries } from '#lib/utils/countries.ts';
	import { formatNumber, formatPercent } from '#lib/utils/format.ts';
	import { localHref } from '#lib/utils/localHref.ts';
	import { getPlayerAvatarUrl } from '#lib/utils/user.ts';
	import { GlobeIcon } from '@lucide/svelte';

	const PLAYERS_PER_PAGE = 50;
	const TOP = 3;
	const countries = getLeaderboardCountries().map(({ code, name }) => ({
		value: code,
		label: name
	}));

	// Everything is in the address, so back, forward and shared links just work
	const params = $derived(page.url.searchParams);
	const rankingType = $derived(params.get('type') === 'score' ? 'score' : 'pp');
	const country = $derived(params.get('country') || 'all');
	const currentPage = $derived(Math.max(1, parseInt(params.get('page') ?? '1', 10) || 1));

	let isLoading = $state(true);
	let hasFailed = $state(false);
	let players = $state.raw<LeaderboardPlayer[]>([]);
	let totalPages = $state(1);

	const byScore = $derived(rankingType === 'score');
	const top = $derived(currentPage === 1 && !hasFailed ? players.slice(0, TOP) : []);
	const rest = $derived(players.slice(top.length));
	const firstRank = $derived((currentPage - 1) * PLAYERS_PER_PAGE + top.length + 1);

	const columns = $derived<ColumnDef[]>([
		{ key: 'rank', label: m.rank(), class: 'text-left tablet-sm:pl-5' },
		{ key: 'player', label: m.player(), class: 'text-left' },
		{
			key: 'accuracy',
			label: m.accuracy(),
			class: 'max-tablet-sm:hidden text-right tablet-sm:px-4'
		},
		{
			key: 'plays',
			label: m.profile_plays(),
			class: 'max-tablet-sm:hidden text-right tablet-sm:px-4'
		},
		{
			key: 'value',
			label: byScore ? m.score() : m.leaderboard_performance(),
			class: 'text-right tablet-sm:pr-5',
			sorted: true
		}
	]);

	function open(change: { type?: string; country?: string; page?: number }) {
		const url = new URL(page.url.href);
		const next = { type: rankingType, country, page: 1, ...change };
		for (const [name, value, fallback] of [
			['type', next.type, 'pp'],
			['country', next.country, 'all'],
			['page', String(next.page), '1']
		]) {
			if (value === fallback) url.searchParams.delete(name);
			else url.searchParams.set(name, value);
		}
		goto(`${url.pathname}${url.search}`, { reset: false });
	}

	function openPage(next: number) {
		open({ page: next });
		window.scrollTo({ top: 0, behavior: 'smooth' });
	}

	$effect(() => {
		const controller = new AbortController();
		const query = `type=${rankingType}&country=${encodeURIComponent(country)}&page=${currentPage}&limit=${PLAYERS_PER_PAGE}`;
		isLoading = true;

		fetch(`/api/leaderboard?${query}`, { signal: controller.signal })
			.then(async (response) => {
				if (!response.ok) throw new Error(`HTTP ${response.status}`);
				const data = await response.json();
				players = data.players;
				totalPages = data.totalPages;
				hasFailed = false;
				isLoading = false;
			})
			.catch((error) => {
				if (controller.signal.aborted) return;
				console.error('Failed to fetch leaderboard:', error);
				players = [];
				hasFailed = true;
				isLoading = false;
			});

		return () => controller.abort();
	});
</script>

<Seo title="{m.leaderboard()} - osu!droid Hub" description={m.leaderboard_description()} />

<ContentLayout>
	<div class="flex flex-col gap-3 tablet-sm:gap-6">
		<div class="flex flex-wrap items-center gap-3">
			<h1 class="mr-auto text-[22px] font-bold text-white tablet-sm:text-2xl">{m.leaderboard()}</h1>
			<Segmented
				label={m.leaderboard_ranking_type()}
				value={rankingType}
				options={[
					{ value: 'pp', label: m.leaderboard_performance() },
					{ value: 'score', label: m.score() }
				]}
				onchange={(type) => open({ type })}
				class="max-tablet-sm:order-last max-tablet-sm:w-full"
			/>
			<SelectBox
				id="country-filter"
				label={m.leaderboard_country_filter()}
				value={country}
				options={countries}
				onchange={(code) => open({ country: code })}
				Icon={GlobeIcon}
				class="max-w-[55%]"
			/>
		</div>

		{#if top.length}
			<ol
				class="grid grid-cols-3 gap-2 transition-opacity tablet-sm:gap-4 {isLoading
					? 'opacity-50'
					: ''}"
			>
				{#each top as player, i (player.userId)}
					<li class="min-w-0"><PodiumCard {player} rank={i + 1} {byScore} /></li>
				{/each}
			</ol>
		{/if}

		{#if rest.length || !top.length}
			<LeaderboardTable
				label={m.leaderboard()}
				rows={rest}
				{columns}
				{isLoading}
				error={hasFailed ? m.leaderboard_error() : null}
				emptyMessage={m.leaderboard_empty()}
				loadingMessage={m.leaderboard_loading()}
				getRowKey={(player) => player.userId}
			>
				{#snippet row(player, i)}
					<tr class="border-[#3C3C3C] text-sm transition-colors not-first:border-t hover:bg-[#333]">
						<td class="w-px py-1.5 pr-1.5 pl-2.5 whitespace-nowrap text-gray-400 tablet-sm:pl-5">
							#{firstRank + i}
						</td>
						<td class="px-1.5 py-1.5">
							<a
								href={localHref(`/users/${player.userId}`)}
								class="flex min-h-9 items-center gap-2.5 text-white hover:text-pink-300"
							>
								<img
									src={getPlayerAvatarUrl(player.userId, 128)}
									alt=""
									loading="lazy"
									class="size-9 shrink-0 rounded-lg bg-[#3C3C3C] object-cover tablet-sm:size-8"
								/>
								<span class="min-w-0">
									<span
										class="flex items-center gap-1.5 leading-tight font-semibold tablet-sm:gap-2.5"
									>
										{#if player.country}
											<span class="fi fi-{player.country.toLowerCase()} shrink-0 rounded-xs"></span>
										{/if}
										<span class="min-w-0 wrap-anywhere">{player.username}</span>
									</span>
									<span class="block text-[11px] text-gray-400 tablet-sm:hidden">
										{m.plays_count({ count: player.playcount, n: formatNumber(player.playcount) })}
										· {formatPercent(player.accuracy)}
									</span>
								</span>
							</a>
						</td>
						<td class="px-4 text-right whitespace-nowrap text-gray-300 max-tablet-sm:hidden">
							{formatPercent(player.accuracy)}
						</td>
						<td class="px-4 text-right whitespace-nowrap text-gray-300 max-tablet-sm:hidden">
							{formatNumber(player.playcount)}
						</td>
						<td
							class="w-px pr-2.5 pl-1.5 text-right font-bold whitespace-nowrap text-white tablet-sm:pr-5"
						>
							{byScore ? formatNumber(player.score ?? 0) : `${formatNumber(player.pp ?? 0)}pp`}
						</td>
					</tr>
				{/snippet}
			</LeaderboardTable>
		{/if}

		{#if totalPages > 1 && players.length}
			<Pager page={currentPage} {totalPages} onchange={openPage} />
		{/if}
	</div>
</ContentLayout>
