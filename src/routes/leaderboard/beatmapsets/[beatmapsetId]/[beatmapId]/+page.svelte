<script lang="ts">
	import { m } from '#lib/paraglide/messages.js';
	import { formatNumber, formatPercent } from '#lib/utils/format.ts';
	import Seo from '#lib/components/layouts/Seo.svelte';
	import { untrack } from 'svelte';
	import { page } from '$app/state';
	import { tooltip } from '#lib/actions/tooltip.ts';
	import ContentLayout from '#lib/components/layouts/ContentLayout.svelte';
	import LetterRank from '#lib/components/ui/LetterRank.svelte';
	import MessagePage from '#lib/components/layouts/MessagePage.svelte';
	import LeaderboardTable, {
		type ColumnDef
	} from '#lib/components/leaderboard/LeaderboardTable.svelte';
	import Pager from '#lib/components/ui/Pager.svelte';
	import ModRow from '#lib/components/users/ModRow.svelte';
	import { localHref } from '#lib/utils/localHref.ts';
	import { goto } from '$app/navigation';
	import type { BeatmapExtended, Beatmapset } from '#lib/models/osuApi/beatmap.ts';
	import type { BeatmapScore } from '#lib/models/beatmapScore.ts';
	import { getRankColor } from '#lib/utils/leaderboard.ts';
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

	let isScoresLoading = $state(true);
	let beatmapsetError = $state<string | null>(null);
	let scoresError = $state<string | null>(null);

	let fetchController: AbortController | null = null;

	// Computed Properties
	let hasNextPage = $derived(scores.length === SCORES_PER_PAGE);
	let totalPages = $derived(hasNextPage ? currentPage + 2 : currentPage + 1);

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

	const WIDE = 'max-tablet-sm:hidden tablet-lg:px-3';
	const columns = $derived.by<ColumnDef[]>(() => {
		const byPp = {
			key: 'pp',
			label: 'PP',
			sorted: order === 'pp',
			onSort: () => handleOrderChange('pp')
		};
		return [
			{ key: 'rank', label: '#', class: 'text-center tablet-sm:pl-4' },
			{ key: 'grade', label: m.beatmap_grade(), class: `${WIDE} text-center` },
			{ key: 'player', label: m.player(), class: 'text-left' },
			{ key: 'mods', label: m.mods(), class: `${WIDE} text-left` },
			{ key: 'accuracy', label: m.accuracy(), class: `${WIDE} text-right` },
			{ key: 'combo', label: m.combo(), class: `${WIDE} text-right` },
			{ key: 'miss', label: m.miss(), class: `${WIDE} text-right` },
			{ key: 'date', label: m.date(), class: 'max-tablet-lg:hidden px-3 text-right' },
			{ ...byPp, class: `${WIDE} text-right` },
			{
				key: 'score',
				label: m.score(),
				class: 'text-right pr-2.5 tablet-sm:pr-4',
				sorted: order === 'score',
				onSort: () => handleOrderChange('score'),
				// A phone shows the pp under the score, in one column
				phoneBefore: byPp
			}
		];
	});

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
			if (!beatmap?.checksum) {
				isScoresLoading = false;
			}
		}
	}

	function resetFetchState(): void {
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

<ContentLayout>
	{#if beatmapsetError}
		<MessagePage title={m.beatmap_not_found_title()} message={beatmapsetError} />
	{:else}
		<div class="flex flex-col gap-3 tablet-sm:gap-5">
			{#if beatmap && beatmapset}
				<BeatmapHeader
					bind:this={headerRef}
					{beatmap}
					{beatmapset}
					{availableBeatmaps}
					{numericBeatmapId}
					onDifficultyChange={handleDifficultyChange}
				/>
			{:else}
				<div class="h-65 animate-pulse rounded-xl bg-[#2A2A2A]"></div>
			{/if}

			<LeaderboardTable
				label={m.beatmap_leaderboard()}
				rows={scores}
				{columns}
				isLoading={isScoresLoading}
				error={scoresError}
				emptyMessage={m.scores_empty()}
				loadingMessage={m.scores_loading()}
				phoneHeader
				getRowKey={(score) => score.id}
			>
				{#snippet row(score, i)}
					{const rank = $derived(currentPage * SCORES_PER_PAGE + i + 1)}
					{const mods = $derived(playUtils.parseModsArray(score.mods))}
					{const isMaxCombo = $derived(!!beatmap?.max_combo && score.combo >= beatmap.max_combo)}
					{const combo = $derived(`${formatNumber(score.combo)}x`)}
					{const comboColor = $derived(isMaxCombo ? 'font-semibold text-green-400' : '')}
					<tr
						class="border-[#3C3C3C] text-sm whitespace-nowrap transition-colors not-first:border-t hover:bg-[#383838] {rank ===
						1
							? 'bg-[#333]'
							: ''}"
					>
						<td
							class="w-px px-1.5 py-1.5 text-center font-bold max-tablet-sm:min-w-9 tablet-sm:pl-4 {getRankColor(
								rank
							)}"
						>
							{rank}
						</td>
						<td class="px-1.5 text-center max-tablet-sm:hidden tablet-lg:px-3">
							<LetterRank bright rank={score.mark} sx="font-bold" />
						</td>
						<td class="px-1.5 py-1.5">
							<div class="flex items-center gap-2 tablet-sm:gap-3">
								<a
									href={localHref(`/users/${score.uid}`)}
									tabindex="-1"
									aria-hidden="true"
									class="shrink-0"
								>
									<img
										src={getPlayerAvatarUrl(score.uid, 128)}
										alt=""
										loading="lazy"
										class="size-8 rounded bg-[#3C3C3C] object-cover"
									/>
								</a>
								<div class="min-w-0 flex-1">
									<div class="flex items-center justify-between gap-2">
										<a
											href={localHref(`/users/${score.uid}`)}
											class="min-w-0 leading-tight font-semibold wrap-anywhere whitespace-normal text-white hover:text-pink-300"
										>
											{score.username}
										</a>
										<ModRow {mods} size={18} class="shrink-0 tablet-sm:hidden" />
									</div>
									<p
										class="mt-0.5 flex flex-wrap gap-x-1.5 text-[11px] phone-lg:gap-x-2 text-gray-400 tablet-sm:hidden"
									>
										<LetterRank bright rank={score.mark} sx="font-bold" />
										<span>{formatPercent(score.accuracy * 100)}</span>
										<span class={comboColor}>{combo}</span>
										<span>{m.miss_count({ count: formatNumber(score.miss ?? 0) })}</span>
									</p>
								</div>
							</div>
						</td>
						<td class="px-1.5 max-tablet-sm:hidden tablet-lg:px-3">
							<ModRow {mods} size={22} class="!justify-start" />
						</td>
						<td class="px-1.5 text-right text-gray-200 max-tablet-sm:hidden tablet-lg:px-3">
							{formatPercent(score.accuracy * 100)}
						</td>
						<td class="px-1.5 text-right text-gray-200 max-tablet-sm:hidden tablet-lg:px-3">
							<span class={comboColor}>{combo}</span>
						</td>
						<td class="px-1.5 text-right text-gray-200 max-tablet-sm:hidden tablet-lg:px-3">
							{formatNumber(score.miss ?? 0)}
						</td>
						<td class="px-1.5 text-right text-gray-400 max-tablet-lg:hidden tablet-lg:px-3">
							<span use:tooltip={{ text: formatExactTime(score.date) }}>
								{formatRelativeTime(score.date)}
							</span>
						</td>
						<td
							class="px-1.5 text-right font-semibold text-pink-400 max-tablet-sm:hidden tablet-lg:px-3"
						>
							{formatNumber(Math.round(score.pp))}pp
						</td>
						<td class="w-px py-1.5 pr-2.5 pl-1.5 text-right font-bold text-white tablet-sm:pr-4">
							{formatNumber(score.score)}
							<span class="mt-0.5 block text-xs font-semibold text-pink-400 tablet-sm:hidden">
								{formatNumber(Math.round(score.pp))}pp
							</span>
						</td>
					</tr>
				{/snippet}
			</LeaderboardTable>

			{#if totalPages > 1 && !scoresError}
				<Pager
					page={currentPage + 1}
					{totalPages}
					isTotalKnown={false}
					onchange={handlePageChange}
				/>
			{/if}
		</div>
	{/if}
</ContentLayout>
