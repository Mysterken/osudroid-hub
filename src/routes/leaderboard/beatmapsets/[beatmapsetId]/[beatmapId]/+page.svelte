<script lang="ts">
	import { m } from '#lib/paraglide/messages.js';
	import { formatNumber, formatPercent } from '#lib/utils/format.ts';
	import Seo from '#lib/components/layouts/Seo.svelte';
	import { untrack } from 'svelte';
	import { page } from '$app/state';
	import { tooltip } from '#lib/actions/tooltip.ts';
	import SearchBar from '#lib/components/ui/SearchBar.svelte';
	import ContentLayout from '#lib/components/layouts/ContentLayout.svelte';
	import Footer from '#lib/components/layouts/Footer.svelte';
	import LetterRank from '#lib/components/ui/LetterRank.svelte';
	import ModIcon from '#lib/components/ui/ModIcon.svelte';
	import LeaderboardTable from '#lib/components/leaderboard/LeaderboardTable.svelte';
	import LeaderboardFilters from '#lib/components/leaderboard/LeaderboardFilters.svelte';
	import type { FilterDef } from '#lib/components/leaderboard/LeaderboardFilters.svelte';
	import { CircleAlertIcon } from '@lucide/svelte';
	import { localHref } from '#lib/utils/localHref.ts';
	import { goto } from '$app/navigation';
	import type { BeatmapExtended, Beatmapset } from '#lib/models/osuApi/beatmap.ts';
	import type { BeatmapScore } from '#lib/models/beatmapScore.ts';
	import { getRankColor, getRankIcon } from '#lib/utils/leaderboard.ts';
	import { playUtils, convertTitleToBeatmapMetadata } from '#lib/utils/playUtils.ts';
	import { SvelteURLSearchParams } from 'svelte/reactivity';
	import { fetchWithLocalCache } from '#lib/utils/fetchWithLocalCache.ts';
	import { formatExactTime, formatRelativeTime } from '#lib/utils/time.ts';
	import BeatmapHeader from '#lib/components/leaderboard/BeatmapHeader.svelte';
	import { getPlayerAvatarUrl } from '#lib/utils/user.ts';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();

	const CACHE_TTL_1H = 60 * 60 * 1000;
	const SCORES_PER_PAGE = 100;
	const MD5_REGEX = /^[a-fA-F0-9]{32}$/i;

	let headerRef = $state<ReturnType<typeof BeatmapHeader>>();

	// Route Parameters
	const beatmapsetId = $derived(parseInt(page.params.beatmapsetId ?? '0', 10));
	const beatmapParam = $derived(String(page.params.beatmapId ?? '').trim());
	const isHashBeatmap = $derived(MD5_REGEX.test(beatmapParam));
	const numericBeatmapId = $derived(isHashBeatmap ? null : parseInt(beatmapParam, 10));

	// Filter State
	let currentPage = $state(parseInt(page.url.searchParams.get('page') ?? '0', 10));

	let order = $state<'score' | 'pp'>(
		(page.url.searchParams.get('order') as 'score' | 'pp') ?? 'score'
	);

	// Data State
	let beatmapset = $state<Beatmapset | null>(null);
	let beatmap = $state<BeatmapExtended | null>(null);
	let scores = $state<BeatmapScore[]>([]);

	let isBeatmapsetLoading = $state(true);
	let isScoresLoading = $state(true);
	let beatmapsetError = $state<string | null>(null);
	let scoresError = $state<string | null>(null);

	let fetchController: AbortController | null = null;

	// Computed Properties
	let hasNextPage = $derived(scores.length === SCORES_PER_PAGE);
	let totalPages = $derived(hasNextPage ? currentPage + 2 : currentPage + 1);
	let totalCount = $derived(
		hasNextPage
			? (currentPage + 2) * SCORES_PER_PAGE
			: currentPage * SCORES_PER_PAGE + scores.length
	);

	// What the visitor loaded, or what the server looked up for a link preview
	const seoMap = $derived(
		beatmap && beatmapset
			? {
					title: beatmapset.title,
					artist: beatmapset.artist,
					creator: beatmapset.creator,
					version: beatmap.version
				}
			: data.preview
	);
	const mapName = $derived(seoMap ? `${seoMap.artist} - ${seoMap.title} [${seoMap.version}]` : '');
	const pageTitle = $derived(
		seoMap ? `${mapName} - osu!droid Hub` : `${m.beatmap_leaderboard()} - osu!droid Hub`
	);
	const seoDescription = $derived(
		seoMap
			? m.beatmap_seo_description({ map: mapName, creator: seoMap.creator })
			: m.beatmap_seo_description_generic()
	);

	const filters = $derived<FilterDef[]>([
		{
			id: 'score-order',
			label: m.beatmap_sort_by(),
			value: order,
			options: [
				{ value: 'score', label: m.score() },
				{ value: 'pp', label: 'PP' }
			],
			onChange: (v) => handleOrderChange(v as 'score' | 'pp')
		}
	]);

	const columns = [
		{ key: 'rank', label: m.rank(), align: 'left' as const, width: 'w-12' },
		{ key: 'grade', label: m.beatmap_grade(), align: 'center' as const },
		{ key: 'player', label: m.player(), align: 'left' as const },
		{ key: 'score', label: m.score(), align: 'right' as const },
		{ key: 'accuracy', label: m.accuracy(), align: 'right' as const },
		{ key: 'combo', label: m.max_combo(), align: 'right' as const },
		{ key: 'miss', label: m.miss(), align: 'right' as const },
		{ key: 'pp', label: 'pp', align: 'right' as const },
		{ key: 'date', label: m.beatmap_time(), align: 'right' as const },
		{ key: 'mods', label: m.mods(), align: 'right' as const }
	];

	// Get all beatmaps in the beatmapset for difficulty selector
	let availableBeatmaps = $derived(
		beatmapset?.beatmaps
			?.filter((b) => b.mode === 'osu')
			.sort((a, b) => a.difficulty_rating - b.difficulty_rating) ?? []
	) as BeatmapExtended[];

	async function fetchBeatmapset(): Promise<void> {
		resetFetchState();
		abortPreviousFetch();

		try {
			if (isHashBeatmap) {
				await handleHashBeatmapFlow();
			} else {
				await handleStandardBeatmapFlow();
			}
		} catch (err) {
			handleFetchError(err);
		} finally {
			isBeatmapsetLoading = false;
			if (!beatmap?.checksum) {
				isScoresLoading = false;
			}
		}
	}

	function resetFetchState(): void {
		isBeatmapsetLoading = true;
		isScoresLoading = true;
		beatmapsetError = null;
		scoresError = null;

		beatmap = null;
		beatmapset = null;
		scores = [];
	}

	function abortPreviousFetch(): void {
		if (!fetchController) return;
		try {
			fetchController.abort();
		} catch {
			/* ignore */
		}
		fetchController = null;
	}

	async function handleHashBeatmapFlow(): Promise<void> {
		const fallbackBeatmap = (await fetchWithLocalCache(`/api/beatmaps/${beatmapParam}`, undefined, {
			ttlMs: CACHE_TTL_1H
		})) as BeatmapExtended;

		beatmap = fallbackBeatmap;

		if (fallbackBeatmap.beatmapset_id && fallbackBeatmap.beatmapset_id > 0 && fallbackBeatmap.id) {
			beatmapset = (await fetchWithLocalCache(
				`/api/beatmapset/${fallbackBeatmap.beatmapset_id}`,
				undefined,
				{ ttlMs: CACHE_TTL_1H }
			)) as Beatmapset;
			beatmapsetError = null;

			untrack(() => {
				goto(
					localHref(
						`/leaderboard/beatmapsets/${fallbackBeatmap.beatmapset_id}/${fallbackBeatmap.id}`
					),
					{ replaceState: true }
				);
			});
		} else {
			beatmapset = buildPseudoBeatmapset(fallbackBeatmap);
			beatmapsetError = null;
		}
	}

	async function handleStandardBeatmapFlow(): Promise<void> {
		beatmapset = (await fetchWithLocalCache(`/api/beatmapset/${beatmapsetId}`, undefined, {
			ttlMs: CACHE_TTL_1H
		})) as Beatmapset;

		const found =
			(beatmapset.beatmaps?.find((b) => b.id === numericBeatmapId) as BeatmapExtended) ?? null;

		if (!found) {
			beatmap = null;
			beatmapsetError = m.beatmap_not_in_set();
			return;
		}

		beatmap = found;
		beatmapsetError = null;
	}

	function buildPseudoBeatmapset(fallbackBeatmap: BeatmapExtended): Beatmapset {
		return {
			id: 0,
			title: fallbackBeatmap.beatmapset?.title ?? m.unknown_title(),
			artist: fallbackBeatmap.beatmapset?.artist ?? m.unknown_artist(),
			creator: fallbackBeatmap.beatmapset?.creator ?? m.unknown_mapper(),
			status: -2,
			covers: fallbackBeatmap.beatmapset?.covers ?? {},
			preview_url: fallbackBeatmap.beatmapset?.preview_url ?? '',
			beatmaps: [fallbackBeatmap]
		} as Beatmapset;
	}

	function handleFetchError(err: unknown): void {
		beatmap = null;
		beatmapset = null;

		beatmapsetError =
			err instanceof Error && /404/.test(err.message)
				? m.beatmapset_not_found()
				: m.beatmapset_load_error();
		console.error('Error fetching beatmapset:', err);
	}

	async function fetchScores(): Promise<void> {
		if (!beatmap?.checksum) {
			isScoresLoading = false;
			return;
		}

		if (fetchController) fetchController.abort();
		fetchController = new AbortController();
		const signal = fetchController.signal;

		isScoresLoading = true;
		scoresError = null;

		try {
			const url = `/api/leaderboard/beatmaps/${beatmap.checksum}?order=${order}&page=${currentPage}`;
			const data = await fetchWithLocalCache(url, { signal }, { ttlMs: 5 * 60 * 1000 });

			if (signal.aborted) return;

			scores = Array.isArray(data) ? data : [];

			reconstructFallbackMetadataIfNeeded();
		} catch (err) {
			if (err instanceof Error && err.name === 'AbortError') return;
			scoresError = m.scores_load_error();
		} finally {
			if (!fetchController?.signal.aborted) {
				isScoresLoading = false;
			}
		}
	}

	function reconstructFallbackMetadataIfNeeded(): void {
		// Early return guard clause flattens the logic entirely
		if (!isHashBeatmap || scores.length === 0 || !scores[0].filename || beatmapset?.id) {
			return;
		}

		const meta = convertTitleToBeatmapMetadata(scores[0].filename);

		if (beatmapset) {
			beatmapset = {
				...beatmapset,
				title: meta.songTitle || beatmapset.title,
				artist: meta.songArtist || beatmapset.artist,
				creator: meta.mapper || beatmapset.creator
			} as Beatmapset;
		}

		if (beatmap) {
			beatmap = {
				...beatmap,
				version: meta.difficulty || beatmap.version
			} as BeatmapExtended;
		}
	}

	function updateUrl(): void {
		const params = new SvelteURLSearchParams();
		if (order !== 'score') params.set('order', order);
		if (currentPage !== 0) params.set('page', String(currentPage));
		const qs = params.toString();
		const baseUrl = localHref(`/leaderboard/beatmapsets/${beatmapsetId}/${beatmapParam}`);
		const targetUrl = qs ? `${baseUrl}?${qs}` : baseUrl;
		goto(targetUrl, { reset: false, replaceState: true });
	}

	function handleOrderChange(newOrder: 'score' | 'pp'): void {
		order = newOrder;
		currentPage = 0;
		updateUrl();
		fetchScores();
	}

	function handlePageChange(p: number): void {
		currentPage = p - 1;
		updateUrl();
		fetchScores();
		window.scrollTo({ top: 0, behavior: 'smooth' });
	}

	function handleDifficultyChange(newBeatmapId: number): void {
		if (newBeatmapId === numericBeatmapId) return;
		headerRef?.stopPreview();
		goto(localHref(`/leaderboard/beatmapsets/${beatmapsetId}/${newBeatmapId}`), {
			refreshAll: true
		});
	}

	// Synchronization Effect

	$effect(() => {
		const currentSetId = beatmapsetId;
		const currentMapParam = beatmapParam;
		const currentNumericMapId = numericBeatmapId;

		if (!Number.isNaN(currentSetId) && currentMapParam) {
			untrack(() => {
				headerRef?.stopPreview();

				currentPage = parseInt(page.url.searchParams.get('page') ?? '0', 10);
				order = (page.url.searchParams.get('order') as 'score' | 'pp') ?? 'score';

				if (isHashBeatmap) {
					fetchBeatmapset()
						.then(() => {
							if (beatmap?.checksum) fetchScores();
						})
						.catch(() => {});
					return;
				}

				if (
					currentNumericMapId !== null &&
					beatmapset?.beatmaps?.some((b) => b.id === currentNumericMapId)
				) {
					beatmap =
						(beatmapset.beatmaps.find((b) => b.id === currentNumericMapId) as BeatmapExtended) ??
						null;

					if (beatmap) {
						beatmapsetError = null;
						fetchScores();
					} else {
						beatmapsetError = m.beatmap_not_in_set();
						isScoresLoading = false;
					}
				} else {
					fetchBeatmapset()
						.then(() => {
							if (beatmap?.checksum) fetchScores();
						})
						.catch(() => {});
				}
			});
		}
	});
</script>

<Seo
	title={pageTitle}
	description={seoDescription}
	canonicalUrl={data.preview ? `${page.url.origin}${data.preview.path}` : undefined}
	image={data.preview?.cover}
/>

<SearchBar />

<ContentLayout>
	<div class="flex flex-col gap-6 py-6">
		{#if isBeatmapsetLoading}
			<div class="relative rounded-xl overflow-hidden bg-[#2A2A2A] animate-pulse">
				<div class="h-48 tablet-sm:h-64"></div>
			</div>
		{:else if beatmap && beatmapset}
			<BeatmapHeader
				bind:this={headerRef}
				{beatmap}
				{beatmapset}
				{availableBeatmaps}
				{numericBeatmapId}
				onDifficultyChange={handleDifficultyChange}
			/>
		{:else if beatmapsetError}
			<div class="flex flex-col items-center gap-2 my-8 text-red-400">
				<CircleAlertIcon size={48} />
				<h1 class="text-xl font-bold">{m.beatmap_not_found_title()}</h1>
				<p class="text-sm text-gray-400">{beatmapsetError}</p>
			</div>
		{/if}

		<LeaderboardFilters {filters} />

		<LeaderboardTable
			rows={scores}
			{columns}
			isLoading={isScoresLoading}
			hasError={!!scoresError || (!beatmap?.checksum && !!beatmapsetError)}
			currentPage={currentPage + 1}
			{totalPages}
			pageSize={SCORES_PER_PAGE}
			{totalCount}
			emptyMessage={m.scores_empty()}
			loadingMessage={m.scores_loading()}
			onPageChange={handlePageChange}
			getRowKey={(score) => score.id}
		>
			{#snippet error()}
				{#if !beatmap?.checksum && beatmapsetError}
					<div class="flex flex-col items-center gap-2 my-4 text-gray-400">
						<CircleAlertIcon size={24} class="text-red-400" />
						<span class="text-sm">{m.scores_unavailable({ reason: beatmapsetError })}</span>
					</div>
				{:else if scoresError}
					<div class="flex flex-col items-center gap-2 my-4 text-red-400">
						<CircleAlertIcon size={24} />
						<span class="text-sm">{scoresError}</span>
					</div>
				{/if}
			{/snippet}

			{#snippet row(score, i)}
				{@const rank = currentPage * SCORES_PER_PAGE + i + 1}
				{@const rankColor = getRankColor(rank)}
				{@const mods = playUtils.parseModsArray(score.mods)}
				{@const isMaxCombo = beatmap?.max_combo && score.combo >= beatmap.max_combo}
				<tr
					class="border-b border-gray-800 hover:bg-[#333333] transition-colors whitespace-nowrap text-sm"
				>
					<td class="px-3 py-3">
						<div class="flex items-center gap-1.5">
							<span class="font-semibold {rankColor}">#{rank}</span>
						</div>
					</td>

					<td class="px-2 py-3 text-center">
						<LetterRank
							rank={score.mark}
							sx="inline-flex size-7 text-white font-bold text-sm bg-[#1A1A1A] border border-[#3C3C3C] rounded items-center justify-center"
						/>
					</td>

					<td class="px-3 py-3">
						<a
							href={localHref(`/users/${score.uid}`)}
							class="flex items-center gap-2 hover:opacity-80 transition-opacity"
						>
							<div class="relative size-6 shrink-0 rounded-md overflow-hidden bg-gray-800">
								<div class="absolute inset-0 animate-pulse bg-gray-700"></div>
								<img
									src={getPlayerAvatarUrl(score.uid)}
									alt={score.username}
									class="relative z-10 w-full h-full object-cover opacity-0 transition-opacity duration-300"
									onload={(e) => {
										const target = e.target as HTMLImageElement;
										target.classList.remove('opacity-0');
										target.previousElementSibling?.remove();
									}}
								/>
							</div>
							<span class="text-white font-medium hover:underline">{score.username}</span>
						</a>
					</td>

					<td class="px-3 py-3 text-right">
						<span class="text-white font-semibold tracking-wide">{formatNumber(score.score)}</span>
					</td>

					<td class="px-3 py-3 text-right">
						<span class="text-gray-200">{formatPercent(score.accuracy * 100)}</span>
					</td>

					<td class="px-3 py-3 text-right">
						<span
							class={isMaxCombo ? 'font-bold' : 'text-gray-200'}
							style={isMaxCombo ? 'color: hsl(90, 100%, 70%)' : ''}
						>
							{formatNumber(score.combo)}x
						</span>
					</td>

					<td class="px-3 py-3 text-right">
						<span class="font-bold {score.miss > 0 ? 'text-red-400' : 'text-gray-500'}">
							{formatNumber(score.miss ?? 0)}
						</span>
					</td>

					<td class="px-3 py-3 text-right">
						<span class="text-pink-400 font-bold">{Math.round(score.pp)}</span>
					</td>

					<td class="px-3 py-3 text-right text-gray-500 text-xs">
						<span use:tooltip={{ text: formatExactTime(score.date) }}>
							{formatRelativeTime(score.date)}
						</span>
					</td>

					<td class="px-3 py-3 text-right">
						<div class="flex gap-0.5 justify-end">
							{#each mods as mod (mod)}
								<ModIcon {mod} size={18} />
							{/each}
						</div>
					</td>
				</tr>
			{/snippet}

			{#snippet card(score, i)}
				{@const rank = currentPage * SCORES_PER_PAGE + i + 1}
				{@const rankColor = getRankColor(rank)}
				{@const RankIcon = getRankIcon(rank)}
				{@const mods = playUtils.parseModsArray(score.mods)}
				{@const isMaxCombo = beatmap?.max_combo && score.combo >= beatmap.max_combo}
				<div class="border-b border-gray-800 p-4 hover:bg-[#333333] transition-colors">
					<div class="flex items-center gap-3">
						<div class="flex items-center gap-1 w-10 shrink-0">
							{#if RankIcon}
								<RankIcon size={14} class={rankColor} />
							{/if}
							<span class="text-xs font-semibold {rankColor}">#{rank}</span>
						</div>
						<LetterRank
							rank={score.mark}
							sx="flex size-8 min-w-8 text-white font-bold text-sm bg-[#1A1A1A] border border-[#3C3C3C] rounded items-center justify-center"
						/>
						<a
							href={localHref(`/users/${score.uid}`)}
							class="flex items-center gap-2 flex-1 min-w-0 hover:opacity-80 transition-opacity"
						>
							<div class="relative size-8 shrink-0 rounded-lg overflow-hidden bg-gray-800">
								<div class="absolute inset-0 animate-pulse bg-gray-700"></div>
								<img
									src={getPlayerAvatarUrl(score.uid)}
									alt={score.username}
									class="relative z-10 w-full h-full object-cover opacity-0 transition-opacity duration-300"
									onload={(e) => {
										const target = e.target as HTMLImageElement;
										target.classList.remove('opacity-0');
										target.previousElementSibling?.remove();
									}}
								/>
							</div>
							<span class="text-white font-medium text-sm truncate">{score.username}</span>
						</a>
						<div class="text-right shrink-0">
							<p class="text-white text-sm font-semibold">{formatNumber(score.score)}</p>
							<p class="text-gray-400 text-xs">{formatPercent(score.accuracy * 100)}</p>
						</div>
					</div>
					<div class="flex items-center justify-between mt-2 pl-[3.25rem] gap-2 flex-wrap">
						<div class="flex gap-0.5 items-center">
							{#each mods as mod (mod)}
								<ModIcon {mod} size={16} />
							{/each}
						</div>
						<div class="flex items-center gap-3 text-xs text-gray-400 ml-auto">
							<span
								class={isMaxCombo ? 'font-bold' : ''}
								style={isMaxCombo ? 'color: hsl(90, 100%, 70%)' : ''}
							>
								{score.combo}x combo
							</span>
							<span class="text-red-400">{m.miss_count({ count: score.miss })}</span>
							<span class="text-white font-semibold">
								{Math.round(score.pp)}<span class="text-gray-400 font-normal">pp</span>
							</span>
							<span use:tooltip={{ text: formatExactTime(score.date) }}>
								{formatRelativeTime(score.date)}
							</span>
						</div>
					</div>
				</div>
			{/snippet}
		</LeaderboardTable>
	</div>
</ContentLayout>

<Footer />
